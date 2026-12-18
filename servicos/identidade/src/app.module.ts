/**
 * Serviço de IDENTIDADE: login, sessões, unidades, membros, papéis, convites e emissão do token de contexto.
 * Só é chamado pelo gateway (GuardaDoGateway). Arquitetura: docs/arquitetura/visao-geral.md.
 */
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AcessoPorContextoModule, verificadorPorJwksLocal, chavePublicaDe } from '@central/nucleo/acesso';
import { BancoModule } from '@central/nucleo/banco';
import { provedoresGlobaisDoServico } from '@central/nucleo/http';
import { SaudeModule } from '@central/nucleo/saude';
import { POOL } from '@central/nucleo/banco';
import { RegistroImutavelModule } from '@central/nucleo/registro-imutavel';
import { ThrottlerModule } from '@nestjs/throttler';
import type pg from 'pg';
import { AcessoModule } from './acesso/acesso.module.js';
import { CABECALHO_IP_DO_CLIENTE } from './acesso/auth.js';
import { GuardaDoGateway } from './acesso/guarda-do-gateway.js';
import { AMBIENTE, type Ambiente } from './ambiente.js';
import * as esquema from './banco/esquema.js';
import { MensageriaModule } from './mensageria/mensageria.module.js';
import { TitularesModule } from './titulares/titulares.module.js';

@Global()
@Module({})
class AmbienteModule {}

@Module({})
export class AppModule {
  static registrar(ambiente: Ambiente): DynamicModule {
    return {
      module: AppModule,
      imports: [
        {
          module: AmbienteModule,
          providers: [{ provide: AMBIENTE, useValue: Object.freeze({ ...ambiente }) }],
          exports: [AMBIENTE],
        },
        // Todas as requisições chegam do gateway: o IP que interessa é o do CLIENTE, que o gateway
        // informa no cabeçalho interno (só aceito junto com a chave do gateway).
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: 300 }],
          getTracker: (requisicao: Record<string, unknown>) => {
            const cabecalhos = requisicao['headers'] as Record<string, string | undefined>;
            return cabecalhos[CABECALHO_IP_DO_CLIENTE] ?? String(requisicao['ip']);
          },
        }),
        BancoModule.registrar({
          url: ambiente.BANCO_URL,
          maximo: ambiente.BANCO_POOL_MAXIMO,
          tempoParaConectarMs: ambiente.BANCO_TEMPO_PARA_CONECTAR_MS,
          nomeDaAplicacao: 'identidade',
          esquema,
        }),
        RegistroImutavelModule.registrar({
          endereco: ambiente.REGISTRO_ENDERECO,
          bucket: ambiente.REGISTRO_BUCKET,
          regiao: ambiente.REGISTRO_REGIAO,
          estilo: ambiente.REGISTRO_ESTILO,
          credenciais: { chave: ambiente.REGISTRO_CHAVE, segredo: ambiente.REGISTRO_SEGREDO },
        }),
        AcessoModule,
        // Rotas protegidas da própria identidade (pedidos de titulares): o gateway troca a sessão por um token de
        // contexto, como nos outros serviços, e a identidade o confere com a PRÓPRIA chave pública, sem buscar o JWKS.
        AcessoPorContextoModule.registrar({
          verificador: verificadorPorJwksLocal({ keys: [chavePublicaDe(ambiente.CONTEXTO_CHAVE_PRIVADA)] }),
        }),
        TitularesModule,
        MensageriaModule,
        SaudeModule.registrar({
          inject: [POOL],
          verificacoes: (pool: pg.Pool) => [{ nome: 'banco', verificar: () => pool.query('select 1') }],
        }),
      ],
      providers: provedoresGlobaisDoServico(GuardaDoGateway),
    };
  }
}
