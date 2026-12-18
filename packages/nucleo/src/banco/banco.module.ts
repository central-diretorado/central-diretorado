import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import type pg from 'pg';
import { Banco, DRIZZLE, POOL } from './banco.js';
import { criarDrizzle, criarPool } from './pool.js';
import { verificarSegurancaDoBanco } from './verificacao-de-seguranca.js';

export interface OpcoesDoBancoModule {
  url: string;
  maximo: number;
  nomeDaAplicacao: string;
  /** Tempo para abrir uma conexão (BANCO_TEMPO_PARA_CONECTAR_MS). Sem ele, o padrão do pool (5 s). */
  tempoParaConectarMs?: number;
  /** Todas as tabelas do serviço (o objeto exportado pelo esquema.ts dele). */
  esquema: Record<string, unknown>;
}

const OPCOES = Symbol('OPCOES_DO_BANCO');

/**
 * Pool + Drizzle + verificação de segurança na partida + fechamento limpo no desligamento.
 * Cada serviço registra o SEU banco (bancos separados: um serviço nunca lê a tabela de outro).
 */
@Global()
@Module({})
export class BancoModule implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: pg.Pool) {}

  static registrar(opcoes: OpcoesDoBancoModule): DynamicModule {
    return {
      module: BancoModule,
      providers: [
        { provide: OPCOES, useValue: opcoes },
        {
          provide: POOL,
          inject: [OPCOES],
          useFactory: (o: OpcoesDoBancoModule) =>
            criarPool({
              url: o.url,
              maximo: o.maximo,
              nomeDaAplicacao: o.nomeDaAplicacao,
              ...(o.tempoParaConectarMs === undefined ? {} : { tempoParaConectarMs: o.tempoParaConectarMs }),
            }),
        },
        {
          provide: DRIZZLE,
          inject: [POOL, OPCOES],
          useFactory: (pool: pg.Pool, o: OpcoesDoBancoModule) => criarDrizzle(pool, o.esquema),
        },
        Banco,
      ],
      exports: [POOL, DRIZZLE, Banco],
    };
  }

  async onApplicationBootstrap(): Promise<void> {
    await verificarSegurancaDoBanco(this.pool);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
