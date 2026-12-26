/**
 * Tabelas do Passo a passo (tela 06): `roteiro` (o modelo de etapas da unidade) e `aplicacao_de_roteiro` (o roteiro
 * aplicado a uma pessoa). As etapas aplicadas são TAREFAS (`tarefa.aplicacao_de_roteiro_id`), sem tabela paralela.
 * Regras e decisões: docs/servicos/execucao.md#passo-a-passo e ADR 0035.
 *
 * - As etapas do roteiro ficam numa lista JSON na própria linha, como nas trilhas (ADR 0028): a ordem é a posição. A
 *   forma de cada etapa é validada pelo contrato; o banco garante que é uma lista e o tamanho máximo.
 * - A pessoa (consultora ou potencial) fica só pelo ID, sem FK: é do serviço de equipe (ADR 0021).
 * - Nada é apagado pela aplicação: o roteiro é arquivado, e a aplicação é concluída ou cancelada.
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
import {
  ESTADOS_DA_APLICACAO,
  type EtapaDoRoteiro,
  MAXIMO_DE_ETAPAS_DO_ROTEIRO,
  MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO,
  TIPOS_DE_VINCULO,
} from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

/**
 * Lista JSON com no máximo MAXIMO_DE_ETAPAS_DO_ROTEIRO itens (constante do código). O `case` garante a ordem:
 * `jsonb_array_length` daria erro, e não violação do CHECK, se recebesse algo que não é lista.
 */
const etapasValidas = (coluna: AnyPgColumn) =>
  sql`case when jsonb_typeof(${coluna}) = 'array' then jsonb_array_length(${coluna}) <= ${sql.raw(String(MAXIMO_DE_ETAPAS_DO_ROTEIRO))} else false end`;

export const roteiro = pgTable(
  'roteiro',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    nome: text('nome').notNull(),
    descricao: text('descricao'),
    etapas: jsonb('etapas').$type<EtapaDoRoteiro[]>().notNull().default([]),
    /** Arquivar em vez de excluir: as aplicações continuam apontando para o roteiro. */
    arquivadoEm: timestamp('arquivado_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Alvo da FK composta (unidade_id, id): uma aplicação de uma unidade nunca aponta para roteiro de outra.
    unique('roteiro_unidade_id_id_un').on(t.unidadeId, t.id),
    // Um nome por unidade, sem diferença de maiúsculas e contando os arquivados.
    uniqueIndex('roteiro_nome_un').on(t.unidadeId, sql`lower(${t.nome})`),
    check('roteiro_nome_tamanho', sql`char_length(${t.nome}) between 2 and 100`),
    check('roteiro_descricao_tamanho', sql`char_length(${t.descricao}) <= 1000`),
    check('roteiro_etapas_validas', etapasValidas(t.etapas)),
    politicaDeIsolamentoPorUnidade('roteiro'),
  ],
).enableRLS();

export const aplicacaoDeRoteiro = pgTable(
  'aplicacao_de_roteiro',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    roteiroId: uuid('roteiro_id').notNull(),
    /** A pessoa (consultora ou potencial, do serviço de equipe). Os dois vazios: aplicado à própria unidade. */
    vinculoTipo: text('vinculo_tipo'),
    vinculoId: uuid('vinculo_id'),
    /** Dia do início. O prazo de cada etapa é este dia mais os dias da etapa (dias corridos). */
    inicio: date('inicio').notNull(),
    estado: text('estado').notNull().default('ativa'),
    /** Quando a última etapa em aberto foi concluída. */
    concluidaEm: timestamp('concluida_em', comFuso),
    canceladaEm: timestamp('cancelada_em', comFuso),
    motivoDoCancelamento: text('motivo_do_cancelamento'),
    canceladaPor: uuid('cancelada_por'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Alvo da FK composta da tarefa: a etapa de uma unidade nunca aponta para a aplicação de outra.
    unique('aplicacao_de_roteiro_unidade_id_id_un').on(t.unidadeId, t.id),
    foreignKey({
      name: 'aplicacao_de_roteiro_roteiro_fk',
      columns: [t.unidadeId, t.roteiroId],
      foreignColumns: [roteiro.unidadeId, roteiro.id],
    }).onDelete('restrict'),
    // Uma aplicação ativa por roteiro e por pessoa (a unidade conta como uma pessoa: os nulos viram iguais).
    uniqueIndex('aplicacao_de_roteiro_ativa_un')
      .on(
        t.unidadeId,
        t.roteiroId,
        sql`coalesce(${t.vinculoTipo}, '')`,
        sql`coalesce(${t.vinculoId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`${t.estado} = 'ativa'`),
    index('aplicacao_de_roteiro_vinculo_idx').on(t.unidadeId, t.vinculoTipo, t.vinculoId),
    index('aplicacao_de_roteiro_estado_idx').on(t.unidadeId, t.estado),
    check('aplicacao_de_roteiro_estado_valido', sql`${t.estado} in (${listaSql(ESTADOS_DA_APLICACAO)})`),
    check('aplicacao_de_roteiro_vinculo_tipo_valido', sql`${t.vinculoTipo} in (${listaSql(TIPOS_DE_VINCULO)})`),
    check('aplicacao_de_roteiro_vinculo_completo', sql`(${t.vinculoTipo} is null) = (${t.vinculoId} is null)`),
    check(
      'aplicacao_de_roteiro_motivo_valido',
      sql`${t.motivoDoCancelamento} in (${listaSql(MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO)})`,
    ),
    // "Concluída" se e somente se houver a data; "cancelada" se e somente se houver data, motivo e quem cancelou.
    check('aplicacao_de_roteiro_conclusao_coerente', sql`(${t.estado} = 'concluida') = (${t.concluidaEm} is not null)`),
    check(
      'aplicacao_de_roteiro_cancelamento_coerente',
      sql`(${t.estado} = 'cancelada') = (${t.canceladaEm} is not null)
        and (${t.estado} = 'cancelada') = (${t.motivoDoCancelamento} is not null)
        and (${t.estado} = 'cancelada') = (${t.canceladaPor} is not null)`,
    ),
    politicaDeIsolamentoPorUnidade('aplicacao_de_roteiro'),
  ],
).enableRLS();
