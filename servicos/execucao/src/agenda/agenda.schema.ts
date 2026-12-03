/**
 * Tabela `compromisso` (tela 08, agenda). Regras e decisões: docs/servicos/execucao.md#agenda.
 *
 * Dia e horário ficam como no relógio da unidade (`date` e `time`, sem fuso): um compromisso futuro continua
 * às 14:00 mesmo que a regra do fuso mude até lá (ADR 0024). Responsável e vínculo guardam só o ID, sem FK
 * (ADR 0021). Compromisso não é apagado pela aplicação: é cancelado, e o histórico fica.
 */
import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, text, time, timestamp, uuid } from 'drizzle-orm/pg-core';
import { ESTADOS_DO_COMPROMISSO, TIPOS_DE_COMPROMISSO, TIPOS_DE_VINCULO } from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

export const compromisso = pgTable(
  'compromisso',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    titulo: text('titulo').notNull(),
    tipo: text('tipo').notNull(),
    estado: text('estado').notNull().default('agendado'),
    /** Dia no fuso da unidade. */
    data: date('data').notNull(),
    /** Horário no relógio da unidade, sem segundos. Sem início, o compromisso é do dia, sem hora marcada. */
    horaInicio: time('hora_inicio', { precision: 0 }),
    horaFim: time('hora_fim', { precision: 0 }),
    local: text('local'),
    descricao: text('descricao'),
    /** Pessoa com acesso à unidade (conta da identidade). Sem FK: a tabela de usuários é de outro serviço. */
    responsavelId: uuid('responsavel_id'),
    /** Com quem é o compromisso (consultora ou potencial, do serviço de equipe). */
    vinculoTipo: text('vinculo_tipo'),
    vinculoId: uuid('vinculo_id'),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    index('compromisso_periodo_idx').on(t.unidadeId, t.data, t.horaInicio),
    index('compromisso_responsavel_idx').on(t.unidadeId, t.responsavelId, t.data),
    index('compromisso_vinculo_idx').on(t.unidadeId, t.vinculoTipo, t.vinculoId, t.data),
    check('compromisso_titulo_tamanho', sql`char_length(${t.titulo}) between 2 and 200`),
    check('compromisso_local_tamanho', sql`char_length(${t.local}) <= 200`),
    check('compromisso_descricao_tamanho', sql`char_length(${t.descricao}) <= 2000`),
    check('compromisso_tipo_valido', sql`${t.tipo} in (${listaSql(TIPOS_DE_COMPROMISSO)})`),
    check('compromisso_estado_valido', sql`${t.estado} in (${listaSql(ESTADOS_DO_COMPROMISSO)})`),
    check('compromisso_vinculo_tipo_valido', sql`${t.vinculoTipo} in (${listaSql(TIPOS_DE_VINCULO)})`),
    check('compromisso_vinculo_completo', sql`(${t.vinculoTipo} is null) = (${t.vinculoId} is null)`),
    // Término só com início, e depois dele (o compromisso não atravessa a meia-noite).
    check(
      'compromisso_horario_coerente',
      sql`${t.horaFim} is null or (${t.horaInicio} is not null and ${t.horaFim} > ${t.horaInicio})`,
    ),
    politicaDeIsolamentoPorUnidade('compromisso'),
  ],
).enableRLS();
