/**
 * Tabela `consultora`: o cadastro único que conecta as demais áreas (produção, tarefas, agenda,
 * treinamentos, trilhas). Regras e decisões: docs/servicos/equipe.md#consultoras.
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
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

export const consultora = pgTable(
  'consultora',
  {
    /** ID interno estável (UUID v7, gerado pelo PostgreSQL 18). Mudar nome ou código nunca muda o ID. */
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Unidade (vem do token de contexto, assinado pela identidade). Sem FK: a tabela de unidades é de outro serviço. */
    unidadeId: uuid('unidade_id').notNull(),
    /** Código MK: único dentro da unidade quando informado (base da deduplicação na importação). */
    codigoMk: text('codigo_mk'),
    nome: text('nome').notNull(),
    telefone: text('telefone'),
    email: text('email'),
    dataInicio: date('data_inicio'),
    /** Quem iniciou esta consultora (outra consultora da MESMA unidade; garantido pela FK composta). */
    iniciadoraId: uuid('iniciadora_id'),
    /** Código oficial (ex.: A3). NULL = "A confirmar". Lista oficial pendente de validação. */
    statusOficial: text('status_oficial'),
    observacoes: text('observacoes'),
    /** Conta de acesso da própria consultora, quando ela tiver login (acesso individual futuro). */
    usuarioId: uuid('usuario_id'),
    /** Arquivar em vez de excluir: preserva histórico, produção e vínculos. */
    arquivadaEm: timestamp('arquivada_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Alvo das FKs compostas (unidade_id, id): impede que um registro de uma unidade aponte para
    // uma consultora de OUTRA unidade, mesmo que o código da aplicação tenha um erro.
    unique('consultora_unidade_id_id_un').on(t.unidadeId, t.id),
    uniqueIndex('consultora_codigo_mk_un')
      .on(t.unidadeId, t.codigoMk)
      .where(sql`${t.codigoMk} is not null`),
    uniqueIndex('consultora_usuario_un')
      .on(t.unidadeId, t.usuarioId)
      .where(sql`${t.usuarioId} is not null`),
    index('consultora_unidade_nome_idx').on(t.unidadeId, t.nome),
    foreignKey({
      name: 'consultora_iniciadora_fk',
      columns: [t.unidadeId, t.iniciadoraId],
      foreignColumns: [t.unidadeId, t.id],
    }).onDelete('restrict'),
    check('consultora_nome_tamanho', sql`char_length(${t.nome}) between 2 and 120`),
    check('consultora_codigo_mk_formato', sql`${t.codigoMk} ~ '^[A-Z0-9]{3,20}$'`),
    check('consultora_status_oficial_formato', sql`${t.statusOficial} ~ '^[A-Z0-9]{1,10}$'`),
    check('consultora_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 2000`),
    check('consultora_iniciadora_diferente', sql`${t.iniciadoraId} <> ${t.id}`),
    politicaDeIsolamentoPorUnidade('consultora'),
  ],
).enableRLS();
