/**
 * Pendência de anonimização (ADR 0032, passo 2 da eliminação).
 *
 * Quando a identidade publica `titular.eliminacao_pedida`, o consumidor de cada serviço com dado de titular (equipe,
 * execução e desenvolvimento) só anota aqui QUEM deve ser anonimizado, com o papel da aplicação. Quem anonimiza é a
 * manutenção do serviço (papel `<serviço>_manutencao`, ADR 0029), que depois apaga a linha. Assim a aplicação não
 * ganha permissão de reescrever o histórico.
 *
 * A tabela é a mesma nos três serviços: o esquema de cada um a reexporta, para o drizzle-kit gerar a migração, e a
 * migração de segurança dá as permissões (aplicação: só INSERT; manutenção: SELECT e DELETE).
 *
 * Só IDs: nenhum nome, contato ou texto livre.
 */
import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { DadosDeEliminacaoPedida } from '@central/contratos';
import type { Transacao } from './banco.js';
import { politicaDeIsolamentoPorUnidade } from './rls.js';

export const anonimizacaoPendente = pgTable(
  'anonimizacao_pendente',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    /** O pedido na identidade: a manutenção devolve o andamento com ele (`titular.eliminacao_concluida`). */
    pedidoId: uuid('pedido_id').notNull(),
    /** O protocolo do pedido: vai na chave do registro de exclusões, com o nome do serviço. */
    protocolo: text('protocolo').notNull(),
    /** eliminacao ou oposicao: vai para o registro de exclusões como motivo. */
    motivo: text('motivo').notNull(),
    consultoraId: uuid('consultora_id'),
    potencialId: uuid('potencial_id'),
    clienteId: uuid('cliente_id'),
    contaId: uuid('conta_id'),
    recebidaEm: timestamp('recebida_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // O mesmo pedido entregue de novo (outra mensagem com o mesmo pedido) não vira outra pendência.
    unique('anonimizacao_pendente_pedido_un').on(t.pedidoId),
    // O protocolo entra na chave do objeto no registro imutável: só o formato do contrato, nada de barra ou espaço.
    check('anonimizacao_pendente_protocolo_formato', sql`${t.protocolo} ~ '^[0-9]{8}-[A-HJ-NP-Z2-9]{6}$'`),
    check('anonimizacao_pendente_motivo_valido', sql`${t.motivo} in ('eliminacao', 'oposicao')`),
    check(
      'anonimizacao_pendente_com_pessoa',
      sql`num_nonnulls(${t.consultoraId}, ${t.potencialId}, ${t.clienteId}, ${t.contaId}) > 0`,
    ),
    politicaDeIsolamentoPorUnidade('anonimizacao_pendente'),
  ],
).enableRLS();

/**
 * Anota a pendência na unidade da transação. Repetição do mesmo pedido não faz nada. Sem RETURNING: a aplicação só
 * tem INSERT nesta tabela.
 */
export async function anotarAnonimizacaoPendente(
  tx: Transacao,
  unidadeId: string,
  dados: DadosDeEliminacaoPedida,
): Promise<void> {
  await tx
    .insert(anonimizacaoPendente)
    .values({
      unidadeId,
      pedidoId: dados.pedidoId,
      protocolo: dados.protocolo,
      motivo: dados.motivo,
      consultoraId: dados.pessoa.consultoraId,
      potencialId: dados.pessoa.potencialId,
      clienteId: dados.pessoa.clienteId,
      contaId: dados.pessoa.contaId,
    })
    .onConflictDoNothing();
}
