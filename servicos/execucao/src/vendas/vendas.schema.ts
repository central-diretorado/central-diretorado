/**
 * Tabelas das VENDAS (tela 05, segunda parte). Regras e decisões: docs/servicos/execucao.md#vendas e ADR 0031.
 *
 * - `produto`: catálogo da unidade. Não é apagado: é arquivado (as vendas apontam para ele).
 * - `venda`: a compra de uma cliente, num dia. Não é editada: a aplicação só pode gravar o cancelamento (GRANT de
 *   UPDATE só nessas colunas, na migração 0007). A venda registrada de novo aponta para a cancelada.
 * - `item_da_venda`: só de acréscimo. Guarda o nome, o preço e o custo da hora, para que mudar o catálogo não altere
 *   vendas antigas.
 * - `movimento_da_venda`: recebimentos e estornos, com data e valor. Só de acréscimo, menos a remoção de um
 *   recebimento lançado por engano (a linha fica, marcada). O estorno nasce no cancelamento e nunca é removido.
 *
 * Valores em centavos (inteiro). Sem campo de texto livre (LGPD, D5).
 */
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  ITENS_MAXIMOS_POR_VENDA,
  MOTIVOS_DE_CANCELAMENTO,
  PRIMEIRO_DIA_DA_VENDA,
  QUANTIDADE_MAXIMA_POR_ITEM,
  TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO,
  TIPOS_DE_MOVIMENTO,
  VALOR_MAXIMO_EM_CENTAVOS,
} from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';
import { cliente } from '../clientes/clientes.schema.js';

const comFuso = { withTimezone: true } as const;

/** Lista e números SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));
const numeroSql = (valor: number) => sql.raw(String(valor));
const diaSql = (dia: string) => sql.raw(`'${dia}'::date`);

export const produto = pgTable(
  'produto',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    nome: text('nome').notNull(),
    precoEmCentavos: integer('preco_em_centavos').notNull(),
    /** Custo para a unidade. Sem ele, a venda não calcula o lucro. */
    custoEmCentavos: integer('custo_em_centavos'),
    arquivadoEm: timestamp('arquivado_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    unique('produto_unidade_id_id_un').on(t.unidadeId, t.id),
    // Um nome por unidade, sem diferença de maiúsculas, arquivados incluídos (para voltar, desarquive).
    uniqueIndex('produto_nome_un').on(t.unidadeId, sql`lower(${t.nome})`),
    check(
      'produto_nome_tamanho',
      sql`char_length(${t.nome}) between 2 and ${numeroSql(TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO)}`,
    ),
    check('produto_preco_valido', sql`${t.precoEmCentavos} between 0 and ${numeroSql(VALOR_MAXIMO_EM_CENTAVOS)}`),
    check('produto_custo_valido', sql`${t.custoEmCentavos} between 0 and ${numeroSql(VALOR_MAXIMO_EM_CENTAVOS)}`),
    politicaDeIsolamentoPorUnidade('produto'),
  ],
).enableRLS();

export const venda = pgTable(
  'venda',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    clienteId: uuid('cliente_id').notNull(),
    /** Dia da compra. */
    data: date('data').notNull(),
    /** Venda cancelada que esta substitui ("Registrar de novo"). */
    substituiVendaId: uuid('substitui_venda_id'),
    canceladaEm: timestamp('cancelada_em', comFuso),
    motivoDoCancelamento: text('motivo_do_cancelamento'),
    canceladaPor: uuid('cancelada_por'),
    canceladaPorNome: text('cancelada_por_nome'),
    /** Quem registrou (do token): ID e nome, para a tela não depender da conta continuar existindo. */
    criadoPor: uuid('criado_por').notNull(),
    criadoPorNome: text('criado_por_nome').notNull(),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    unique('venda_unidade_id_id_un').on(t.unidadeId, t.id),
    // Cada venda cancelada é substituída no máximo uma vez.
    unique('venda_substitui_un').on(t.substituiVendaId),
    // Os indicadores do mês são lidos na hora: filtram por unidade e dia da compra.
    index('venda_data_idx').on(t.unidadeId, t.data),
    index('venda_cliente_idx').on(t.unidadeId, t.clienteId, t.data),
    foreignKey({
      name: 'venda_cliente_fk',
      columns: [t.unidadeId, t.clienteId],
      foreignColumns: [cliente.unidadeId, cliente.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'venda_substitui_fk',
      columns: [t.unidadeId, t.substituiVendaId],
      foreignColumns: [t.unidadeId, t.id],
    }).onDelete('restrict'),
    check('venda_data_valida', sql`${t.data} >= ${diaSql(PRIMEIRO_DIA_DA_VENDA)}`),
    check('venda_nao_substitui_a_si', sql`${t.substituiVendaId} <> ${t.id}`),
    check('venda_motivo_valido', sql`${t.motivoDoCancelamento} in (${listaSql(MOTIVOS_DE_CANCELAMENTO)})`),
    // Cancelada tem motivo, quando e quem; não cancelada não tem nenhum dos três.
    check(
      'venda_cancelamento_coerente',
      sql`(${t.canceladaEm} is null) = (${t.motivoDoCancelamento} is null)
        and (${t.canceladaEm} is null) = (${t.canceladaPor} is null)
        and (${t.canceladaEm} is null) = (${t.canceladaPorNome} is null)`,
    ),
    check(
      'venda_nomes_tamanho',
      sql`char_length(${t.criadoPorNome}) <= 200 and char_length(${t.canceladaPorNome}) <= 200`,
    ),
    politicaDeIsolamentoPorUnidade('venda'),
  ],
).enableRLS();

export const itemDaVenda = pgTable(
  'item_da_venda',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    vendaId: uuid('venda_id').notNull(),
    produtoId: uuid('produto_id').notNull(),
    /** Ordem do item na venda (0, 1, 2...). */
    posicao: smallint('posicao').notNull(),
    nomeDoProduto: text('nome_do_produto').notNull(),
    quantidade: integer('quantidade').notNull(),
    precoUnitarioEmCentavos: integer('preco_unitario_em_centavos').notNull(),
    custoUnitarioEmCentavos: integer('custo_unitario_em_centavos'),
  },
  (t) => [
    unique('item_da_venda_posicao_un').on(t.vendaId, t.posicao),
    index('item_da_venda_venda_idx').on(t.unidadeId, t.vendaId),
    foreignKey({
      name: 'item_da_venda_venda_fk',
      columns: [t.unidadeId, t.vendaId],
      foreignColumns: [venda.unidadeId, venda.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'item_da_venda_produto_fk',
      columns: [t.unidadeId, t.produtoId],
      foreignColumns: [produto.unidadeId, produto.id],
    }).onDelete('restrict'),
    check('item_da_venda_posicao_valida', sql`${t.posicao} between 0 and ${numeroSql(ITENS_MAXIMOS_POR_VENDA - 1)}`),
    check(
      'item_da_venda_nome_tamanho',
      sql`char_length(${t.nomeDoProduto}) between 2 and ${numeroSql(TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO)}`,
    ),
    check(
      'item_da_venda_quantidade_valida',
      sql`${t.quantidade} between 1 and ${numeroSql(QUANTIDADE_MAXIMA_POR_ITEM)}`,
    ),
    check(
      'item_da_venda_preco_valido',
      sql`${t.precoUnitarioEmCentavos} between 0 and ${numeroSql(VALOR_MAXIMO_EM_CENTAVOS)}`,
    ),
    check(
      'item_da_venda_custo_valido',
      sql`${t.custoUnitarioEmCentavos} between 0 and ${numeroSql(VALOR_MAXIMO_EM_CENTAVOS)}`,
    ),
    politicaDeIsolamentoPorUnidade('item_da_venda'),
  ],
).enableRLS();

export const movimentoDaVenda = pgTable(
  'movimento_da_venda',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    vendaId: uuid('venda_id').notNull(),
    tipo: text('tipo').notNull(),
    /** Dia informado: quando o dinheiro entrou (recebimento) ou voltou para a cliente (estorno). */
    data: date('data').notNull(),
    valorEmCentavos: integer('valor_em_centavos').notNull(),
    registradoEm: timestamp('registrado_em', comFuso).notNull().defaultNow(),
    registradoPor: uuid('registrado_por').notNull(),
    registradoPorNome: text('registrado_por_nome').notNull(),
    removidoEm: timestamp('removido_em', comFuso),
    removidoPor: uuid('removido_por'),
    removidoPorNome: text('removido_por_nome'),
  },
  (t) => [
    index('movimento_da_venda_venda_idx').on(t.unidadeId, t.vendaId),
    index('movimento_da_venda_data_idx').on(t.unidadeId, t.data),
    foreignKey({
      name: 'movimento_da_venda_venda_fk',
      columns: [t.unidadeId, t.vendaId],
      foreignColumns: [venda.unidadeId, venda.id],
    }).onDelete('restrict'),
    check('movimento_da_venda_tipo_valido', sql`${t.tipo} in (${listaSql(TIPOS_DE_MOVIMENTO)})`),
    check('movimento_da_venda_data_valida', sql`${t.data} >= ${diaSql(PRIMEIRO_DIA_DA_VENDA)}`),
    check(
      'movimento_da_venda_valor_valido',
      sql`${t.valorEmCentavos} between 1 and ${numeroSql(VALOR_MAXIMO_EM_CENTAVOS)}`,
    ),
    // Só o recebimento pode ser removido; removido tem quando e quem.
    check(
      'movimento_da_venda_remocao_coerente',
      sql`(${t.removidoEm} is null or ${t.tipo} = 'recebimento')
        and (${t.removidoEm} is null) = (${t.removidoPor} is null)
        and (${t.removidoEm} is null) = (${t.removidoPorNome} is null)`,
    ),
    check(
      'movimento_da_venda_nomes_tamanho',
      sql`char_length(${t.registradoPorNome}) <= 200 and char_length(${t.removidoPorNome}) <= 200`,
    ),
    politicaDeIsolamentoPorUnidade('movimento_da_venda'),
  ],
).enableRLS();
