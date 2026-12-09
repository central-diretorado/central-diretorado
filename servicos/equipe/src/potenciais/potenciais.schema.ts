/**
 * Tabelas do funil de POTENCIAIS (tela 03). Regras e decisões: docs/servicos/equipe.md#potenciais.
 *
 * - `potencial`: a pessoa abordada, sua etapa no funil e o próximo retorno.
 * - `interacao_potencial`: cada contato registrado. Somente acréscimo (a aplicação não tem UPDATE nem
 *   DELETE nela): o histórico do funil não é reescrito.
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
import { CANAIS_DE_CONTATO, ETAPAS_DO_POTENCIAL, ETAPAS_EDITAVEIS, NIVEIS_DE_INTERESSE } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';
import { consultora } from '../consultoras/consultoras.schema.js';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

export const potencial = pgTable(
  'potencial',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    nome: text('nome').notNull(),
    telefone: text('telefone'),
    email: text('email'),
    etapa: text('etapa').notNull().default('novo_contato'),
    proximaAcao: text('proxima_acao'),
    proximoContatoEm: date('proximo_contato_em'),
    /** Dia do contato mais recente (mantido pelo registro de contato). */
    ultimoContatoEm: date('ultimo_contato_em'),
    /** Consultora da unidade que trouxe o potencial; vira a iniciadora na conversão. */
    iniciadoraId: uuid('iniciadora_id'),
    /** Consultora criada ou vinculada na conversão (início confirmado). */
    consultoraId: uuid('consultora_id'),
    convertidoEm: timestamp('convertido_em', comFuso),
    observacoes: text('observacoes'),
    /**
     * Confirmação de que a pessoa tem 18 anos ou mais (LGPD, docs/seguranca/lgpd.md). Sem data de nascimento: só
     * quando e quem confirmou (do token). Anuláveis por enquanto, porque cadastros anteriores à regra não têm a
     * confirmação; viram NOT NULL antes de entrar dado real (docs/requisitos/pendencias.md#lgpd).
     */
    maioridadeConfirmadaEm: timestamp('maioridade_confirmada_em', comFuso),
    maioridadeConfirmadaPor: uuid('maioridade_confirmada_por'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    unique('potencial_unidade_id_id_un').on(t.unidadeId, t.id),
    // Uma consultora corresponde a no máximo um potencial convertido: impede contar o mesmo início duas vezes.
    uniqueIndex('potencial_consultora_un')
      .on(t.unidadeId, t.consultoraId)
      .where(sql`${t.consultoraId} is not null`),
    index('potencial_funil_idx').on(t.unidadeId, t.etapa, t.proximoContatoEm),
    index('potencial_unidade_nome_idx').on(t.unidadeId, t.nome),
    // FKs compostas: iniciadora e consultora precisam ser da MESMA unidade, mesmo com erro no código.
    foreignKey({
      name: 'potencial_iniciadora_fk',
      columns: [t.unidadeId, t.iniciadoraId],
      foreignColumns: [consultora.unidadeId, consultora.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'potencial_consultora_fk',
      columns: [t.unidadeId, t.consultoraId],
      foreignColumns: [consultora.unidadeId, consultora.id],
    }).onDelete('restrict'),
    check('potencial_nome_tamanho', sql`char_length(${t.nome}) between 2 and 120`),
    check('potencial_etapa_valida', sql`${t.etapa} in (${listaSql(ETAPAS_DO_POTENCIAL)})`),
    // Início <=> convertido e vinculado. Também impede mudar a etapa de um potencial já convertido.
    check(
      'potencial_conversao_consistente',
      sql`(${t.etapa} = 'inicio') = (${t.consultoraId} is not null and ${t.convertidoEm} is not null)`,
    ),
    check('potencial_proxima_acao_tamanho', sql`char_length(${t.proximaAcao}) <= 200`),
    check('potencial_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 2000`),
    // A confirmação tem sempre a data e quem confirmou, ou nenhum dos dois (cadastro anterior à regra).
    check(
      'potencial_maioridade_consistente',
      sql`(${t.maioridadeConfirmadaEm} is null) = (${t.maioridadeConfirmadaPor} is null)`,
    ),
    politicaDeIsolamentoPorUnidade('potencial'),
  ],
).enableRLS();

export const interacaoPotencial = pgTable(
  'interacao_potencial',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    potencialId: uuid('potencial_id').notNull(),
    ocorridoEm: date('ocorrido_em').notNull(),
    canal: text('canal').notNull(),
    resposta: text('resposta'),
    interesse: text('interesse'),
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
    index('interacao_potencial_historico_idx').on(t.unidadeId, t.potencialId, t.ocorridoEm),
    index('interacao_potencial_dia_idx').on(t.unidadeId, t.ocorridoEm),
    foreignKey({
      name: 'interacao_potencial_potencial_fk',
      columns: [t.unidadeId, t.potencialId],
      foreignColumns: [potencial.unidadeId, potencial.id],
    }).onDelete('restrict'),
    check('interacao_potencial_canal_valido', sql`${t.canal} in (${listaSql(CANAIS_DE_CONTATO)})`),
    check('interacao_potencial_interesse_valido', sql`${t.interesse} in (${listaSql(NIVEIS_DE_INTERESSE)})`),
    check('interacao_potencial_etapa_valida', sql`${t.etapaNova} in (${listaSql(ETAPAS_EDITAVEIS)})`),
    check('interacao_potencial_resposta_tamanho', sql`char_length(${t.resposta}) <= 500`),
    check('interacao_potencial_proxima_acao_tamanho', sql`char_length(${t.proximaAcao}) <= 200`),
    politicaDeIsolamentoPorUnidade('interacao_potencial'),
  ],
).enableRLS();
