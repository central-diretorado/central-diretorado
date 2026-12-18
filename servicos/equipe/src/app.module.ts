/**
 * Serviço de EQUIPE: consultoras (cadastro único), funil de potenciais e reativação.
 * Só atende requisições com TOKEN DE CONTEXTO válido (GuardaDeContexto), que o gateway obtém da identidade.
 * Publica eventos no RabbitMQ pela caixa de saída. Arquitetura: docs/arquitetura/visao-geral.md.
 */
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AcessoPorContextoModule, GuardaDeContexto, type VerificadorDeContexto } from '@central/nucleo/acesso';
import { BancoModule, POOL } from '@central/nucleo/banco';
import { provedoresGlobaisDoServico } from '@central/nucleo/http';
import { SaudeModule } from '@central/nucleo/saude';
import { ThrottlerModule } from '@nestjs/throttler';
import type pg from 'pg';
import { AMBIENTE, type Ambiente } from './ambiente.js';
import * as esquema from './banco/esquema.js';
import { ConsultorasModule } from './consultoras/consultoras.module.js';
import { MensageriaModule } from './mensageria/mensageria.module.js';
import { PotenciaisModule } from './potenciais/potenciais.module.js';
import { ReativacaoModule } from './reativacao/reativacao.module.js';
import { TitularesModule } from './titulares/titulares.module.js';

@Global()
@Module({})
class AmbienteModule {}

export interface OpcoesDoAppModule {
  /** Testes injetam um verificador com chaves locais; em produção as chaves vêm da identidade (JWKS). */
  verificadorDeContexto?: VerificadorDeContexto;
}

@Module({})
export class AppModule {
  static registrar(ambiente: Ambiente, opcoes: OpcoesDoAppModule = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        {
          module: AmbienteModule,
          providers: [{ provide: AMBIENTE, useValue: Object.freeze({ ...ambiente }) }],
          exports: [AMBIENTE],
        },
        // As requisições chegam do gateway, que informa o IP do cliente. O limite principal por IP
        // fica no gateway; este é um freio extra caso algo dentro da rede abuse do serviço.
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: 600 }],
          getTracker: (requisicao: Record<string, unknown>) => {
            const cabecalhos = requisicao['headers'] as Record<string, string | undefined>;
            return cabecalhos['x-central-ip-cliente'] ?? String(requisicao['ip']);
          },
        }),
        BancoModule.registrar({
          url: ambiente.BANCO_URL,
          maximo: ambiente.BANCO_POOL_MAXIMO,
          tempoParaConectarMs: ambiente.BANCO_TEMPO_PARA_CONECTAR_MS,
          nomeDaAplicacao: 'equipe',
          esquema,
        }),
        AcessoPorContextoModule.registrar(
          opcoes.verificadorDeContexto
            ? { verificador: opcoes.verificadorDeContexto }
            : { urlDoJwks: ambiente.IDENTIDADE_JWKS_URL },
        ),
        MensageriaModule,
        ConsultorasModule,
        PotenciaisModule,
        ReativacaoModule,
        TitularesModule,
        SaudeModule.registrar({
          inject: [POOL],
          verificacoes: (pool: pg.Pool) => [{ nome: 'banco', verificar: () => pool.query('select 1') }],
        }),
      ],
      providers: provedoresGlobaisDoServico(GuardaDeContexto),
    };
  }
}
