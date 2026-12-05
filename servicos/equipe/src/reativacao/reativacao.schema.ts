/**
 * Tabelas da REATIVAÇÃO (tela 04). Regras e decisões: docs/servicos/equipe.md#reativação e
 * docs/adr/0025-reativacao-confirmada-pelo-status-oficial.md.
 *
 * - `configuracao_reativacao`: uma linha por unidade, com os status oficiais que colocam a consultora na base e
 *   os que confirmam a reativação. Tem `id` porque o gatilho de auditoria registra `registro_id`.
 * - `acompanhamento_reativacao`: o plano de ação de uma consultora. No máximo um em andamento por consultora;
 *   os anteriores (reativada ou encerrada) ficam como histórico.
 * - `interacao_reativacao`: cada contato registrado. Somente acréscimo (a aplicação não tem UPDATE nem DELETE).
 */
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CANAIS_DE_CONTATO,
  ETAPAS_DA_REATIVACAO,
  MAXIMO_DE_STATUS_POR_LISTA,
  RESULTADOS_DO_CONTATO_DE_REATIVACAO,
  SITUACOES_DA_REATIVACAO,
} from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';
import { consultora } from '../consultoras/consultoras.schema.js';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

export const configuracaoReativacao = pgTable(
  'configuracao_reativacao',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    statusElegiveis: text('status_elegiveis')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    statusAtivos: text('status_ativos')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    unique('configuracao_reativacao_unidade_un').on(t.unidadeId),
    // Um status nas duas listas colocaria a consultora na base e, ao mesmo tempo, confirmaria a reativação.
    check('configuracao_reativacao_listas_disjuntas', sql`not (${t.statusElegiveis} && ${t.statusAtivos})`),
    check(
      'configuracao_reativacao_tamanho',
      sql`cardinality(${t.statusElegiveis}) <= ${sql.raw(String(MAXIMO_DE_STATUS_POR_LISTA))} and cardinality(${t.statusAtivos}) <= ${sql.raw(String(MAXIMO_DE_STATUS_POR_LISTA))}`,
    ),
    politicaDeIsolamentoPorUnidade('configuracao_reativacao'),
  ],
).enableRLS();

export const acompanhamentoReativacao = pgTable(
  'acompanhamento_reativacao',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    consultoraId: uuid('consultora_id').notNull(),
    etapa: text('etapa').notNull().default('contato'),
    situacao: text('situacao').notNull().default('em_andamento'),
    proximaAcao: text('proxima_acao'),
    proximoContatoEm: date('proximo_contato_em'),
    /** Dia do contato mais recente (mantido pelo registro de contato). */
    ultimoContatoEm: date('ultimo_contato_em'),
    observacoes: text('observacoes'),
    iniciadoEm: timestamp('iniciado_em', comFuso).notNull().defaultNow(),
    /** Preenchidos juntos, só pela confirmação do status oficial (nunca por rota). */
    reativadaEm: timestamp('reativada_em', comFuso),
    statusConfirmado: text('status_confirmado'),
    encerradaEm: timestamp('encerrada_em', comFuso),
    motivoDoEncerramento: text('motivo_do_encerramento'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    unique('acompanhamento_reativacao_unidade_id_id_un').on(t.unidadeId, t.id),
    // No máximo UM acompanhamento em andamento por consultora: o mesmo esforço não é contado duas vezes.
    uniqueIndex('acompanhamento_reativacao_em_andamento_un')
      .on(t.unidadeId, t.consultoraId)
      .where(sql`${t.situacao} = 'em_andamento'`),
    index('acompanhamento_reativacao_lista_idx').on(t.unidadeId, t.situacao, t.proximoContatoEm),
    index('acompanhamento_reativacao_consultora_idx').on(t.unidadeId, t.consultoraId),
    index('acompanhamento_reativacao_reativada_idx').on(t.unidadeId, t.reativadaEm),
    // FK composta: a consultora precisa ser da MESMA unidade, mesmo com erro no código.
    foreignKey({
      name: 'acompanhamento_reativacao_consultora_fk',
      columns: [t.unidadeId, t.consultoraId],
      foreignColumns: [consultora.unidadeId, consultora.id],
    }).onDelete('restrict'),
    check('acompanhamento_reativacao_etapa_valida', sql`${t.etapa} in (${listaSql(ETAPAS_DA_REATIVACAO)})`),
    check('acompanhamento_reativacao_situacao_valida', sql`${t.situacao} in (${listaSql(SITUACOES_DA_REATIVACAO)})`),
    // "Reativada" só existe com a data e o status oficial que a confirmaram; "encerrada", com data e motivo.
    check(
      'acompanhamento_reativacao_reativada_consistente',
      sql`(${t.situacao} = 'reativada') = (${t.reativadaEm} is not null and ${t.statusConfirmado} is not null)`,
    ),
    check(
      'acompanhamento_reativacao_encerrada_consistente',
      sql`(${t.situacao} = 'encerrada') = (${t.encerradaEm} is not null and ${t.motivoDoEncerramento} is not null)`,
    ),
    check('acompanhamento_reativacao_status_formato', sql`${t.statusConfirmado} ~ '^[A-Z0-9]{1,10}$'`),
    check('acompanhamento_reativacao_proxima_acao_tamanho', sql`char_length(${t.proximaAcao}) <= 200`),
    check('acompanhamento_reativacao_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 2000`),
    check('acompanhamento_reativacao_motivo_tamanho', sql`char_length(${t.motivoDoEncerramento}) between 3 and 500`),
    politicaDeIsolamentoPorUnidade('acompanhamento_reativacao'),
  ],
).enableRLS();

export const interacaoReativacao = pgTable(
  'interacao_reativacao',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    acompanhamentoId: uuid('acompanhamento_id').notNull(),
    ocorridoEm: date('ocorrido_em').notNull(),
    canal: text('canal').notNull(),
    resultado: text('resultado'),
    resposta: text('resposta'),
    /** Etapa definida neste contato (null = não mudou). */
    etapaNova: text('etapa_nova'),
    proximaAcao: text('proxima_acao'),
    proximoContatoEm: date('proximo_contato_em'),
    /** Quem registrou (do token de contexto). Sem FK: o histórico sobrevive ao usuário. */
    registradaPor: uuid('registrada_por'),
    registradaPorNome: text('registrada_por_nome'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
  },
  (t) => [
    index('interacao_reativacao_historico_idx').on(t.unidadeId, t.acompanhamentoId, t.ocorridoEm),
    foreignKey({
      name: 'interacao_reativacao_acompanhamento_fk',
      columns: [t.unidadeId, t.acompanhamentoId],
      foreignColumns: [acompanhamentoReativacao.unidadeId, acompanhamentoReativacao.id],
    }).onDelete('restrict'),
    check('interacao_reativacao_canal_valido', sql`${t.canal} in (${listaSql(CANAIS_DE_CONTATO)})`),
    check(
      'interacao_reativacao_resultado_valido',
      sql`${t.resultado} in (${listaSql(RESULTADOS_DO_CONTATO_DE_REATIVACAO)})`,
    ),
    check('interacao_reativacao_etapa_valida', sql`${t.etapaNova} in (${listaSql(ETAPAS_DA_REATIVACAO)})`),
    check('interacao_reativacao_resposta_tamanho', sql`char_length(${t.resposta}) <= 500`),
    check('interacao_reativacao_proxima_acao_tamanho', sql`char_length(${t.proximaAcao}) <= 200`),
    politicaDeIsolamentoPorUnidade('interacao_reativacao'),
  ],
).enableRLS();
