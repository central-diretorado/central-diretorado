/**
 * Tabela `tarefa` (tela 07): central de prioridades com controle de conclusão e histórico.
 * Regras e decisões: docs/servicos/execucao.md#tarefas.
 *
 * Responsável e vínculo guardam só o ID, sem FK: as pessoas são da identidade e as consultoras e potenciais,
 * da equipe (ADR 0021). Tarefa não é apagada pela aplicação: é cancelada, e o histórico fica.
 */
import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { ESTADOS_DA_TAREFA, PRIORIDADES_DA_TAREFA, TIPOS_DE_VINCULO } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

export const tarefa = pgTable(
  'tarefa',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    titulo: text('titulo').notNull(),
    descricao: text('descricao'),
    prioridade: text('prioridade').notNull().default('media'),
    estado: text('estado').notNull().default('pendente'),
    prazo: date('prazo'),
    /** Pessoa com acesso à unidade (conta da identidade). Sem FK: a tabela de usuários é de outro serviço. */
    responsavelId: uuid('responsavel_id'),
    /** Com o que a tarefa se relaciona (consultora ou potencial, do serviço de equipe). */
    vinculoTipo: text('vinculo_tipo'),
    vinculoId: uuid('vinculo_id'),
    resultado: text('resultado'),
    /** Dia da conclusão ("registrar resultado e data", PDF). */
    concluidaEm: date('concluida_em'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    index('tarefa_lista_idx').on(t.unidadeId, t.estado, t.prazo),
    index('tarefa_responsavel_idx').on(t.unidadeId, t.responsavelId),
    index('tarefa_vinculo_idx').on(t.unidadeId, t.vinculoTipo, t.vinculoId),
    check('tarefa_titulo_tamanho', sql`char_length(${t.titulo}) between 2 and 200`),
    check('tarefa_descricao_tamanho', sql`char_length(${t.descricao}) <= 2000`),
    check('tarefa_resultado_tamanho', sql`char_length(${t.resultado}) <= 2000`),
    check('tarefa_prioridade_valida', sql`${t.prioridade} in (${listaSql(PRIORIDADES_DA_TAREFA)})`),
    check('tarefa_estado_valido', sql`${t.estado} in (${listaSql(ESTADOS_DA_TAREFA)})`),
    check('tarefa_vinculo_tipo_valido', sql`${t.vinculoTipo} in (${listaSql(TIPOS_DE_VINCULO)})`),
    check('tarefa_vinculo_completo', sql`(${t.vinculoTipo} is null) = (${t.vinculoId} is null)`),
    // "Concluída" se e somente se houver dia de conclusão; resultado só existe em tarefa concluída.
    check('tarefa_conclusao_consistente', sql`(${t.estado} = 'concluida') = (${t.concluidaEm} is not null)`),
    check('tarefa_resultado_so_na_conclusao', sql`${t.resultado} is null or ${t.estado} = 'concluida'`),
    politicaDeIsolamentoPorUnidade('tarefa'),
  ],
).enableRLS();
