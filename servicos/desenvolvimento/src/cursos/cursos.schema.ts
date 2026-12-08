/**
 * Tabelas da Universidade MK (tela 09): `curso` (o catálogo da unidade) e `registro_de_curso` (o status de um
 * curso para uma consultora). Regras e decisões: docs/servicos/desenvolvimento.md e ADR 0026.
 *
 * - A consultora é guardada só pelo ID, sem FK: o cadastro é do serviço de equipe (ADR 0021).
 * - Consultora sem linha em `registro_de_curso` está "sem registro" naquele curso: nada é criado de antemão.
 * - Curso não é apagado pela aplicação: é arquivado, e os registros continuam.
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
import { CATEGORIAS_DE_CURSO, STATUS_DO_CURSO } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

export const curso = pgTable(
  'curso',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    titulo: text('titulo').notNull(),
    categoria: text('categoria').notNull(),
    /** Arquivar em vez de excluir: o curso sai do catálogo e os registros das consultoras ficam. */
    arquivadoEm: timestamp('arquivado_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Alvo da FK composta (unidade_id, id): um registro de uma unidade nunca aponta para curso de outra.
    unique('curso_unidade_id_id_un').on(t.unidadeId, t.id),
    // Um título por unidade, sem diferença de maiúsculas: é assim que os cursos oficiais não entram duas vezes.
    uniqueIndex('curso_titulo_un').on(t.unidadeId, sql`lower(${t.titulo})`),
    check('curso_titulo_tamanho', sql`char_length(${t.titulo}) between 2 and 200`),
    check('curso_categoria_valida', sql`${t.categoria} in (${listaSql(CATEGORIAS_DE_CURSO)})`),
    politicaDeIsolamentoPorUnidade('curso'),
  ],
).enableRLS();

export const registroDeCurso = pgTable(
  'registro_de_curso',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    cursoId: uuid('curso_id').notNull(),
    /** Consultora do serviço de equipe. Sem FK: o cadastro é de outro serviço (ADR 0021). */
    consultoraId: uuid('consultora_id').notNull(),
    status: text('status').notNull(),
    /** Dia da conclusão ("status com data", PDF). Só existe no status concluído. */
    concluidoEm: date('concluido_em'),
    observacoes: text('observacoes'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Um registro por curso e consultora: marcar de novo atualiza o mesmo registro (o histórico guarda o anterior).
    uniqueIndex('registro_de_curso_un').on(t.unidadeId, t.cursoId, t.consultoraId),
    index('registro_de_curso_consultora_idx').on(t.unidadeId, t.consultoraId),
    index('registro_de_curso_conclusao_idx').on(t.unidadeId, t.status, t.concluidoEm),
    foreignKey({
      name: 'registro_de_curso_curso_fk',
      columns: [t.unidadeId, t.cursoId],
      foreignColumns: [curso.unidadeId, curso.id],
    }).onDelete('restrict'),
    check('registro_de_curso_status_valido', sql`${t.status} in (${listaSql(STATUS_DO_CURSO)})`),
    // "Concluído" se e somente se houver dia de conclusão.
    check('registro_de_curso_conclusao_consistente', sql`(${t.status} = 'concluido') = (${t.concluidoEm} is not null)`),
    check('registro_de_curso_observacoes_tamanho', sql`char_length(${t.observacoes}) <= 1000`),
    politicaDeIsolamentoPorUnidade('registro_de_curso'),
  ],
).enableRLS();
