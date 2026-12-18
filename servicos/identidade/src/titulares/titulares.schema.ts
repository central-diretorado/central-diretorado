/**
 * Tabelas dos pedidos de titulares na identidade (ADR 0032). São as primeiras da identidade com dado de unidade: têm
 * `unidade_id`, RLS forçado (migração 0003) e só são lidas dentro de `banco.naUnidade(...)`.
 */
import { SERVICOS_COM_DADOS_DE_TITULAR } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';
import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

/**
 * O pedido, só com IDs e datas: sem nome, contato nem texto livre. Fica 5 anos. O protocolo vai na resposta à titular
 * e prova o atendimento sem guardar o que foi apagado.
 */
export const pedidoDeTitular = pgTable(
  'pedido_de_titular',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    protocolo: text('protocolo').notNull().unique('pedido_de_titular_protocolo_un'),
    tipo: text('tipo').notNull(),
    consultoraId: uuid('consultora_id'),
    potencialId: uuid('potencial_id'),
    clienteId: uuid('cliente_id'),
    contaId: uuid('conta_id'),
    situacao: text('situacao').notNull(),
    recebidoEm: timestamp('recebido_em', { withTimezone: true }).notNull().defaultNow(),
    /** Último dia para a resposta. */
    prazoEm: date('prazo_em').notNull(),
    registradoPor: uuid('registrado_por').notNull(),
    respondidoEm: date('respondido_em'),
    respondidoPor: uuid('respondido_por'),
  },
  (t) => [
    check('pedido_de_titular_tipo_valido', sql`${t.tipo} in ('acesso', 'eliminacao', 'oposicao')`),
    check('pedido_de_titular_situacao_valida', sql`${t.situacao} in ('em_andamento', 'pronto', 'respondido')`),
    check(
      'pedido_de_titular_com_pessoa',
      sql`num_nonnulls(${t.consultoraId}, ${t.potencialId}, ${t.clienteId}, ${t.contaId}) > 0`,
    ),
    check('pedido_de_titular_resposta_completa', sql`(${t.respondidoEm} is null) = (${t.respondidoPor} is null)`),
    index('pedido_de_titular_unidade_recebido_idx').on(t.unidadeId, t.recebidoEm.desc()),
    politicaDeIsolamentoPorUnidade('pedido_de_titular'),
  ],
).enableRLS();

/**
 * Registro de acesso de quem teve a conta apagada a pedido (Marco Civil, art. 15): o ID da conta, o IP e os horários
 * de cada sessão, sem nome nem e-mail. Copiado na eliminação, fica pelo menos 6 meses depois do fim da sessão.
 */
export const registroDeAcesso = pgTable(
  'registro_de_acesso',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** A unidade do pedido que apagou a conta. */
    unidadeId: uuid('unidade_id').notNull(),
    pedidoId: uuid('pedido_id')
      .notNull()
      .references(() => pedidoDeTitular.id),
    contaId: uuid('conta_id').notNull(),
    enderecoIp: text('endereco_ip'),
    inicio: timestamp('inicio', { withTimezone: true }).notNull(),
    ultimaAtividade: timestamp('ultima_atividade', { withTimezone: true }).notNull(),
    fim: timestamp('fim', { withTimezone: true }).notNull(),
    copiadoEm: timestamp('copiado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('registro_de_acesso_unidade_fim_idx').on(t.unidadeId, t.fim),
    politicaDeIsolamentoPorUnidade('registro_de_acesso'),
  ],
).enableRLS();

/**
 * O que cada serviço fez num pedido que elimina (ADR 0032): uma linha por serviço, só com a data e as contagens. A da
 * identidade entra com o pedido; as outras, com `titular.eliminacao_concluida`. O pedido fica pronto quando os
 * quatro serviços têm linha. A aplicação só insere: a conclusão não muda depois.
 */
export const andamentoDoPedido = pgTable(
  'andamento_do_pedido',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    pedidoId: uuid('pedido_id')
      .notNull()
      .references(() => pedidoDeTitular.id),
    servico: text('servico').notNull(),
    concluidoEm: timestamp('concluido_em', { withTimezone: true }).notNull().defaultNow(),
    anonimizados: integer('anonimizados').notNull(),
    apagados: integer('apagados').notNull(),
  },
  (t) => [
    unique('andamento_do_pedido_servico_un').on(t.pedidoId, t.servico),
    check(
      'andamento_do_pedido_servico_valido',
      sql`${t.servico} in (${sql.raw(SERVICOS_COM_DADOS_DE_TITULAR.map((s) => `'${s}'`).join(', '))})`,
    ),
    check('andamento_do_pedido_contagens_validas', sql`${t.anonimizados} >= 0 and ${t.apagados} >= 0`),
    politicaDeIsolamentoPorUnidade('andamento_do_pedido'),
  ],
).enableRLS();
