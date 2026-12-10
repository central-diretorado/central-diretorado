/**
 * Acesso ao banco para os módulos de negócio de QUALQUER serviço.
 *
 * Regra do projeto: tabela de negócio só é consultada dentro de `naUnidade(...)`.
 * O método abre uma transação e grava nas variáveis da transação quem está pedindo:
 *   app.unidade_id   -> usado pelo RLS (cada unidade só enxerga as próprias linhas)
 *   app.usuario_id   -> usado pelo gatilho de auditoria (quem alterou)
 *   app.usuario_nome -> idem (nome no momento da alteração; o serviço não tem a tabela de usuários)
 *   app.usuario_papel -> idem (papel no momento da alteração; é o que a exportação mostra à titular, ADR 0032)
 *
 * Fora de `naUnidade`, o banco devolve zero linhas e recusa gravações (falha fechada).
 * Decisão: docs/adr/0006-isolamento-por-unidade-com-rls.md.
 */
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export const DRIZZLE = Symbol('DRIZZLE');
export const POOL = Symbol('POOL');

export type BancoDrizzle = NodePgDatabase<Record<string, unknown>>;
export type Transacao = Parameters<Parameters<BancoDrizzle['transaction']>[0]>[0];

/** O mínimo que o banco precisa saber sobre quem está pedindo (vem do token de contexto verificado). */
export interface ContextoDaUnidade {
  unidadeId: string;
  usuarioId: string;
  nome: string;
  /** Papel na unidade (diretora, administradora, consultora). Sem papel (rotinas internas), o histórico fica sem. */
  papel?: string;
}

@Injectable()
export class Banco {
  constructor(@Inject(DRIZZLE) readonly drizzle: BancoDrizzle) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.drizzle.transaction(async (tx) => {
      // set_config(..., true) = vale só até o fim desta transação (não vaza para a próxima requisição
      // que reutilizar a conexão do pool). Os valores vão como parâmetros, nunca concatenados no SQL.
      await tx.execute(
        sql`select set_config('app.unidade_id', ${contexto.unidadeId}, true),
                   set_config('app.usuario_id', ${contexto.usuarioId}, true),
                   set_config('app.usuario_nome', ${contexto.nome}, true),
                   set_config('app.usuario_papel', ${contexto.papel ?? ''}, true)`,
      );
      return trabalho(tx);
    });
  }
}
