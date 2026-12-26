/**
 * Serviço de EXECUÇÃO: tarefas, agenda, clientes, vendas e passo a passo (ADR 0005).
 * Só atende requisições com TOKEN DE CONTEXTO válido (GuardaDeContexto), que o gateway obtém da identidade.
 * Arquitetura: docs/arquitetura/visao-geral.md. Serviço: docs/servicos/execucao.md.
 */
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AcessoPorContextoModule, GuardaDeContexto, type VerificadorDeContexto } from '@central/nucleo/acesso';
import { BancoModule, POOL } from '@central/nucleo/banco';
import { provedoresGlobaisDoServico } from '@central/nucleo/http';
import { SaudeModule } from '@central/nucleo/saude';
import { ThrottlerModule } from '@nestjs/throttler';
import type pg from 'pg';
import { AMBIENTE, type Ambiente } from './ambiente.js';
import { AgendaModule } from './agenda/agenda.module.js';
import { ClientesModule } from './clientes/clientes.module.js';
import * as esquema from './banco/esquema.js';
import { MensageriaModule } from './mensageria/mensageria.module.js';
import { RoteirosModule } from './roteiros/roteiros.module.js';
import { TarefasModule } from './tarefas/tarefas.module.js';
import { VendasModule } from './vendas/vendas.module.js';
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
        // O limite principal por IP fica no gateway; este é um freio extra dentro da rede.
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
          nomeDaAplicacao: 'execucao',
          esquema,
        }),
        AcessoPorContextoModule.registrar(
          opcoes.verificadorDeContexto
            ? { verificador: opcoes.verificadorDeContexto }
            : { urlDoJwks: ambiente.IDENTIDADE_JWKS_URL },
        ),
        TarefasModule,
        AgendaModule,
        ClientesModule,
        VendasModule,
        RoteirosModule,
        TitularesModule,
        MensageriaModule,
        SaudeModule.registrar({
          inject: [POOL],
          verificacoes: (pool: pg.Pool) => [{ nome: 'banco', verificar: () => pool.query('select 1') }],
        }),
      ],
      providers: provedoresGlobaisDoServico(GuardaDeContexto),
    };
  }
}
