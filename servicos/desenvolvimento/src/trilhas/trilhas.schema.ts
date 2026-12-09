/**
 * Tabelas das Trilhas individuais (tela 10): `trilha` (a trilha padrão da unidade) e `plano_individual` (o plano de
 * uma consultora, copiado de uma trilha). Regras e decisões: docs/servicos/desenvolvimento.md e ADR 0028.
 *
 * - As etapas ficam numa lista JSON na própria linha: a ordem é a posição, e o plano copia a lista inteira da trilha
 *   ao nascer. A forma de cada etapa é validada pelo contrato; o banco garante que é uma lista e o tamanho máximo.
 * - Nada é apagado pela aplicação: trilha e plano são arquivados.
 */
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { type Etapa, type EtapaDoPlano, MAXIMO_DE_ETAPAS } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/**
 * Lista JSON com no máximo MAXIMO_DE_ETAPAS itens (constante do código, nunca entrada do usuário). O `case` garante a
 * ordem: `jsonb_array_length` daria erro, e não violação do CHECK, se recebesse algo que não é lista.
 */
const etapasValidas = (coluna: AnyPgColumn) =>
  sql`case when jsonb_typeof(${coluna}) = 'array' then jsonb_array_length(${coluna}) <= ${sql.raw(String(MAXIMO_DE_ETAPAS))} else false end`;

export const trilha = pgTable(
  'trilha',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    nome: text('nome').notNull(),
    descricao: text('descricao'),
    etapas: jsonb('etapas').$type<Etapa[]>().notNull().default([]),
    /** Arquivar em vez de excluir: os planos continuam apontando para a trilha. */
    arquivadoEm: timestamp('arquivado_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Alvo da FK composta (unidade_id, id): um plano de uma unidade nunca aponta para trilha de outra.
    unique('trilha_unidade_id_id_un').on(t.unidadeId, t.id),
    // Um nome por unidade, sem diferença de maiúsculas e contando as arquivadas.
    uniqueIndex('trilha_nome_un').on(t.unidadeId, sql`lower(${t.nome})`),
    check('trilha_nome_tamanho', sql`char_length(${t.nome}) between 2 and 100`),
    check('trilha_descricao_tamanho', sql`char_length(${t.descricao}) <= 1000`),
    check('trilha_etapas_validas', etapasValidas(t.etapas)),
    politicaDeIsolamentoPorUnidade('trilha'),
  ],
).enableRLS();

export const planoIndividual = pgTable(
  'plano_individual',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    /** Consultora do serviço de equipe. Sem FK: o cadastro é de outro serviço (ADR 0021). */
    consultoraId: uuid('consultora_id').notNull(),
    trilhaId: uuid('trilha_id').notNull(),
    objetivo: text('objetivo'),
    inicio: date('inicio').notNull(),
    prazo: date('prazo'),
    observacoes: text('observacoes'),
    /** Cópia das etapas da trilha no dia da criação, mais o que a consultora fez em cada uma. */
    etapas: jsonb('etapas').$type<EtapaDoPlano[]>().notNull(),
    arquivadoEm: timestamp('arquivado_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Um plano em andamento por consultora: para começar outro, o atual é arquivado.
    uniqueIndex('plano_individual_em_andamento_un')
      .on(t.unidadeId, t.consultoraId)
      .where(sql`${t.arquivadoEm} is null`),
    index('plano_individual_trilha_idx').on(t.unidadeId, t.trilhaId),
    foreignKey({
      name: 'plano_individual_trilha_fk',
      columns: [t.unidadeId, t.trilhaId],
      foreignColumns: [trilha.unidadeId, trilha.id],
    }).onDelete('restrict'),
    check('plano_individual_prazo_depois_do_inicio', sql`${t.prazo} is null or ${t.prazo} >= ${t.inicio}`),
    check('plano_individual_objetivo_tamanho', sql`char_length(${t.objetivo}) <= 200`),
    check('plano_individual_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 1000`),
    check('plano_individual_etapas_validas', etapasValidas(t.etapas)),
    politicaDeIsolamentoPorUnidade('plano_individual'),
  ],
).enableRLS();
