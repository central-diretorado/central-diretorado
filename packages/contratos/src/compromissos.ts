/**
 * Contrato da AGENDA (tela 08): os compromissos da unidade, vistos por dia, semana e mês.
 * Regras e decisões: docs/servicos/execucao.md#agenda.
 *
 * - O PDF chama os itens da agenda de "eventos". Aqui eles são COMPROMISSOS, para não confundir com os eventos
 *   entre serviços (eventos.ts).
 * - Dia e horário são os do relógio da unidade, sem fuso no valor: "dia 10, das 14:00 às 15:00" (ADR 0024).
 * - Responsável e vínculo ficam guardados só pelo ID, como nas tarefas (ADR 0021).
 * - Cancelado não some: fica somente leitura até ser reativado, e o histórico de alterações guarda cada passo.
 */
import { z } from './zod.js';
import { idSchema, paginacaoQuerySchema } from './comum.js';
import { textoOpcional } from './consultoras.js';
import { TIPOS_DE_VINCULO, vinculoSchema } from './vinculos.js';

/** Tipos do PDF: entrevista de início, apresentação, treinamento, retorno e reunião. */
export const TIPOS_DE_COMPROMISSO = [
  'entrevista_de_inicio',
  'apresentacao',
  'treinamento',
  'retorno',
  'reuniao',
] as const;
export type TipoDeCompromisso = (typeof TIPOS_DE_COMPROMISSO)[number];
export const ROTULOS_DOS_TIPOS_DE_COMPROMISSO: Readonly<Record<TipoDeCompromisso, string>> = {
  entrevista_de_inicio: 'Entrevista de início',
  apresentacao: 'Apresentação',
  treinamento: 'Treinamento',
  retorno: 'Retorno',
  reuniao: 'Reunião',
};

export const ESTADOS_DO_COMPROMISSO = ['agendado', 'cancelado'] as const;
export type EstadoDoCompromisso = (typeof ESTADOS_DO_COMPROMISSO)[number];
export const ROTULOS_DOS_ESTADOS_DO_COMPROMISSO: Readonly<Record<EstadoDoCompromisso, string>> = {
  agendado: 'Agendado',
  cancelado: 'Cancelado',
};

/** Hora do relógio da unidade, em HH:MM (24 horas). */
export const horaSchema = z.iso.time({ precision: -1, error: 'Hora inválida (use HH:MM).' });

/** Primeiro e último dia que a agenda aceita. */
export const PRIMEIRO_DIA_DA_AGENDA = '2000-01-01';
export const ULTIMO_DIA_DA_AGENDA = '2099-12-31';

/**
 * Dia da agenda (AAAA-MM-DD), no fuso da unidade, entre 2000 e 2099. O limite pega erro de digitação no ano
 * (0202 em vez de 2026), que esconderia o compromisso da agenda, e não deixa chegar ao banco um ano que ele
 * recusa (0000). "AAAA-MM-DD" compara certo como texto.
 */
export const diaDaAgendaSchema = z.iso
  .date('Data inválida.')
  .refine((dia) => dia >= PRIMEIRO_DIA_DA_AGENDA && dia <= ULTIMO_DIA_DA_AGENDA, 'Use uma data entre 2000 e 2099.');

const campos = {
  titulo: z.string().trim().min(2, 'Informe o título.').max(200),
  tipo: z.enum(TIPOS_DE_COMPROMISSO, {
    error: (problema) => (problema.input === undefined ? 'Escolha o tipo.' : 'Tipo inválido.'),
  }),
  data: diaDaAgendaSchema,
  /** Sem hora de início, o compromisso vale para o dia, sem horário marcado. */
  horaInicio: horaSchema.nullable().optional(),
  /** Opcional. Só com a hora de início, e depois dela. */
  horaFim: horaSchema.nullable().optional(),
  /** Endereço ou forma de encontro (ex.: "Videochamada"). Texto livre: a tela não o transforma em link. */
  local: textoOpcional(200),
  descricao: textoOpcional(2000),
  /** Pessoa com acesso à unidade (conta da identidade). Sem informar, ao criar, é quem cria. */
  responsavelId: idSchema.nullable().optional(),
  vinculo: vinculoSchema.nullable().optional(),
};

type Horario = { horaInicio?: string | null | undefined; horaFim?: string | null | undefined };

// "HH:MM" compara certo como texto.
const terminoComInicio = (dados: Horario) => !dados.horaFim || Boolean(dados.horaInicio);
const terminoDepoisDoInicio = (dados: Horario) =>
  !dados.horaFim || !dados.horaInicio || dados.horaFim > dados.horaInicio;
const SEM_INICIO = { message: 'Informe a hora de início.', path: ['horaInicio'] };
const TERMINO_ANTES = { message: 'O término precisa ser depois do início.', path: ['horaFim'] };

export const criarCompromissoSchema = z
  .strictObject(campos)
  .refine(terminoComInicio, SEM_INICIO)
  .refine(terminoDepoisDoInicio, TERMINO_ANTES);
export type CriarCompromisso = z.input<typeof criarCompromissoSchema>;
export type CriarCompromissoValidado = z.output<typeof criarCompromissoSchema>;

/**
 * Edição parcial. Início e término vão juntos: mandar só um deles poderia deixar o término antes do início
 * guardado. Cancelar é mudar o estado para "cancelado"; reativar tem rota própria.
 */
export const atualizarCompromissoSchema = z
  .strictObject({ ...campos, estado: z.enum(ESTADOS_DO_COMPROMISSO, { error: 'Estado inválido.' }) })
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.')
  .refine((dados) => (dados.horaInicio === undefined) === (dados.horaFim === undefined), {
    message: 'Envie a hora de início e a de término juntas.',
    path: ['horaFim'],
  })
  .refine(terminoComInicio, SEM_INICIO)
  .refine(terminoDepoisDoInicio, TERMINO_ANTES);
export type AtualizarCompromisso = z.input<typeof atualizarCompromissoSchema>;
export type AtualizarCompromissoValidado = z.output<typeof atualizarCompromissoSchema>;

export const listarCompromissosQuerySchema = z
  .strictObject({
    ...paginacaoQuerySchema.shape,
    /** Período, com os dois dias incluídos (AAAA-MM-DD, no fuso da unidade). */
    de: diaDaAgendaSchema.optional(),
    ate: diaDaAgendaSchema.optional(),
    /** "agendado" (padrão), "cancelado" ou "todos". */
    estado: z.enum([...ESTADOS_DO_COMPROMISSO, 'todos']).default('agendado'),
    tipo: z.enum(TIPOS_DE_COMPROMISSO).optional(),
    /** "eu" = a pessoa que está pedindo (vem do token); ou o ID de uma pessoa da unidade. */
    responsavel: z.union([z.literal('eu'), idSchema]).optional(),
    vinculoTipo: z.enum(TIPOS_DE_VINCULO).optional(),
    vinculoId: idSchema.optional(),
    /** "crescente" (padrão: o mais cedo primeiro) ou "decrescente" (o histórico, do mais recente para trás). */
    ordem: z.enum(['crescente', 'decrescente']).default('crescente'),
  })
  .refine((filtros) => (filtros.vinculoTipo === undefined) === (filtros.vinculoId === undefined), {
    message: 'Informe o tipo e o ID do vínculo juntos.',
    path: ['vinculoId'],
  })
  .refine((filtros) => !filtros.de || !filtros.ate || filtros.de <= filtros.ate, {
    message: 'A data final precisa ser igual ou posterior à inicial.',
    path: ['ate'],
  });
export type ListarCompromissosQuery = z.input<typeof listarCompromissosQuerySchema>;
export type ListarCompromissosQueryValidada = z.output<typeof listarCompromissosQuerySchema>;

export const compromissoSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  tipo: z.enum(TIPOS_DE_COMPROMISSO),
  estado: z.enum(ESTADOS_DO_COMPROMISSO),
  data: z.string(),
  horaInicio: z.string().nullable(),
  horaFim: z.string().nullable(),
  local: z.string().nullable(),
  descricao: z.string().nullable(),
  responsavelId: z.uuid().nullable(),
  vinculo: z.object({ tipo: z.enum(TIPOS_DE_VINCULO), id: z.uuid() }).nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Compromisso = z.infer<typeof compromissoSchema>;
