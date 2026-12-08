/**
 * Tabelas das Metas (tela 11): `mes_de_metas` (a meta e o realizado de um mês da unidade) e `marco` (marcos de
 * carreira). Regras e decisões: docs/servicos/desenvolvimento.md e ADR 0027.
 *
 * - Mês sem linha está "sem meta": nada é criado de antemão.
 * - Inícios, ativas e A3 realizados só existem no mês FECHADO (gravados no fechamento); os pontos são digitados.
 * - Nada é apagado pela aplicação: o mês é reaberto, e o marco é arquivado.
 */
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  date,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { MAXIMO_DE_UM_INDICADOR } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/** Número de indicador: vazio ou entre 0 e o teto do contrato (constante do código, nunca entrada do usuário). */
const indicadorValido = (coluna: AnyPgColumn) =>
  sql`${coluna} is null or ${coluna} between 0 and ${sql.raw(String(MAXIMO_DE_UM_INDICADOR))}`;

export const mesDeMetas = pgTable(
  'mes_de_metas',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    /** O mês, guardado como o dia 1 (no fuso da unidade). A API usa AAAA-MM. */
    mes: date('mes').notNull(),
    metaPontos: integer('meta_pontos'),
    metaInicios: integer('meta_inicios'),
    metaAtivas: integer('meta_ativas'),
    metaA3: integer('meta_a3'),
    /** Pontos realizados, digitados a partir do relatório oficial. O sistema não calcula pontos. */
    pontos: integer('pontos'),
    /** Realizados confirmados no fechamento. Só existem com o mês fechado. */
    inicios: integer('inicios'),
    ativas: integer('ativas'),
    a3: integer('a3'),
    observacoes: text('observacoes'),
    fechadoEm: timestamp('fechado_em', comFuso),
    fechadoPor: uuid('fechado_por'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Um registro por mês na unidade: gravar de novo atualiza o mesmo (o histórico guarda o anterior).
    uniqueIndex('mes_de_metas_un').on(t.unidadeId, t.mes),
    check('mes_de_metas_dia_1', sql`extract(day from ${t.mes}) = 1`),
    check('mes_de_metas_meta_pontos_valida', indicadorValido(t.metaPontos)),
    check('mes_de_metas_meta_inicios_valida', indicadorValido(t.metaInicios)),
    check('mes_de_metas_meta_ativas_valida', indicadorValido(t.metaAtivas)),
    check('mes_de_metas_meta_a3_valida', indicadorValido(t.metaA3)),
    check('mes_de_metas_pontos_validos', indicadorValido(t.pontos)),
    check('mes_de_metas_inicios_validos', indicadorValido(t.inicios)),
    check('mes_de_metas_ativas_validas', indicadorValido(t.ativas)),
    check('mes_de_metas_a3_valido', indicadorValido(t.a3)),
    // Fechado se e somente se inícios, ativas e A3 estiverem gravados.
    check(
      'mes_de_metas_fechamento_consistente',
      sql`(${t.fechadoEm} is not null) = (${t.inicios} is not null and ${t.ativas} is not null and ${t.a3} is not null)`,
    ),
    check(
      'mes_de_metas_realizado_so_no_fechamento',
      sql`${t.fechadoEm} is not null or (${t.inicios} is null and ${t.ativas} is null and ${t.a3} is null)`,
    ),
    check('mes_de_metas_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 1000`),
    politicaDeIsolamentoPorUnidade('mes_de_metas'),
  ],
).enableRLS();

export const marco = pgTable(
  'marco',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    nome: text('nome').notNull(),
    /** Critério em texto ("a validar no regulamento"): o sistema não calcula elegibilidade. */
    criterio: text('criterio'),
    dataAlvo: date('data_alvo'),
    /** Dia em que o marco foi alcançado, marcado por quem acompanha. */
    alcancadoEm: date('alcancado_em'),
    observacoes: text('observacoes'),
    /** Arquivar em vez de excluir. */
    arquivadoEm: timestamp('arquivado_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Um nome por unidade, sem diferença de maiúsculas e contando os arquivados.
    uniqueIndex('marco_nome_un').on(t.unidadeId, sql`lower(${t.nome})`),
    check('marco_nome_tamanho', sql`char_length(${t.nome}) between 2 and 100`),
    check('marco_criterio_tamanho', sql`char_length(${t.criterio}) <= 1000`),
    check('marco_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 1000`),
    politicaDeIsolamentoPorUnidade('marco'),
  ],
).enableRLS();
