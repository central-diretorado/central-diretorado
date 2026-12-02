/**
 * Contrato das TAREFAS (tela 07): central de prioridades com controle de conclusão e histórico.
 * Regras e decisões: docs/servicos/execucao.md#tarefas.
 *
 * - Responsável e vínculo ficam guardados só pelo ID (ADR 0021). O nome vem, na tela, do serviço dono do
 *   dado: a identidade para pessoas; a equipe para consultoras e potenciais.
 * - Concluir e reabrir têm rotas próprias. Tarefa concluída ou cancelada é somente leitura até ser reaberta,
 *   e o histórico de alterações guarda cada passo.
 */
import { z } from './zod.js';
import { idSchema, paginacaoQuerySchema } from './comum.js';
import { dataOpcionalSchema, textoOpcional } from './consultoras.js';

export const PRIORIDADES_DA_TAREFA = ['alta', 'media', 'baixa'] as const;
export type PrioridadeDaTarefa = (typeof PRIORIDADES_DA_TAREFA)[number];
export const ROTULOS_DAS_PRIORIDADES: Readonly<Record<PrioridadeDaTarefa, string>> = {
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
};

/** Estados do PDF: pendente, em andamento, concluída, em espera ou cancelada. */
export const ESTADOS_DA_TAREFA = ['pendente', 'em_andamento', 'em_espera', 'concluida', 'cancelada'] as const;
export type EstadoDaTarefa = (typeof ESTADOS_DA_TAREFA)[number];
export const ROTULOS_DOS_ESTADOS: Readonly<Record<EstadoDaTarefa, string>> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  em_espera: 'Em espera',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

/** Estados abertos: a tarefa ainda está "nas pendentes" e pode vencer. */
export const ESTADOS_ABERTOS = ['pendente', 'em_andamento', 'em_espera'] as const;

/** Estados que a pessoa escolhe ao editar. Concluir tem rota própria, com resultado e data. */
export const ESTADOS_EDITAVEIS = [...ESTADOS_ABERTOS, 'cancelada'] as const;

/** Com o que a tarefa se relaciona. "cliente" entra quando o módulo de clientes existir. */
export const TIPOS_DE_VINCULO = ['consultora', 'potencial'] as const;
export type TipoDeVinculo = (typeof TIPOS_DE_VINCULO)[number];
export const ROTULOS_DOS_VINCULOS: Readonly<Record<TipoDeVinculo, string>> = {
  consultora: 'Consultora',
  potencial: 'Potencial',
};

export const vinculoSchema = z.strictObject({
  tipo: z.enum(TIPOS_DE_VINCULO, { error: 'Tipo de vínculo inválido.' }),
  id: idSchema,
});
export type Vinculo = z.infer<typeof vinculoSchema>;

const campos = {
  titulo: z.string().trim().min(2, 'Informe o título.').max(200),
  descricao: textoOpcional(2000),
  prioridade: z.enum(PRIORIDADES_DA_TAREFA, { error: 'Prioridade inválida.' }),
  prazo: dataOpcionalSchema,
  /** Pessoa com acesso à unidade (conta da identidade). Sem informar, ao criar, é quem cria. */
  responsavelId: idSchema.nullable().optional(),
  vinculo: vinculoSchema.nullable().optional(),
};

export const criarTarefaSchema = z.strictObject({
  ...campos,
  prioridade: campos.prioridade.default('media'),
  estado: z.enum(ESTADOS_ABERTOS, { error: 'Estado inválido.' }).default('pendente'),
});
export type CriarTarefa = z.input<typeof criarTarefaSchema>;
export type CriarTarefaValidada = z.output<typeof criarTarefaSchema>;

export const atualizarTarefaSchema = z
  .strictObject({ ...campos, estado: z.enum(ESTADOS_EDITAVEIS, { error: 'Estado inválido.' }) })
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarTarefa = z.input<typeof atualizarTarefaSchema>;
export type AtualizarTarefaValidada = z.output<typeof atualizarTarefaSchema>;

/** Concluir: "marcar tarefa, registrar resultado e data" (PDF). Sem data, vale hoje; no futuro, não. */
export const concluirTarefaSchema = z.strictObject({
  resultado: textoOpcional(2000),
  concluidaEm: z.iso.date('Data inválida.').optional(),
});
export type ConcluirTarefa = z.input<typeof concluirTarefaSchema>;
export type ConcluirTarefaValidada = z.output<typeof concluirTarefaSchema>;

export const listarTarefasQuerySchema = z
  .strictObject({
    ...paginacaoQuerySchema.shape,
    busca: z.string().trim().max(100).optional(),
    /** Um estado, "abertas" (padrão: pendentes, em andamento e em espera) ou "todas". */
    estado: z.enum([...ESTADOS_DA_TAREFA, 'abertas', 'todas']).default('abertas'),
    prioridade: z.enum(PRIORIDADES_DA_TAREFA).optional(),
    /** "eu" = a pessoa que está pedindo (vem do token); ou o ID de uma pessoa da unidade. */
    responsavel: z.union([z.literal('eu'), idSchema]).optional(),
    /** Só as vencidas: prazo antes de hoje, ainda abertas. */
    vencidas: z.stringbool().optional(),
    vinculoTipo: z.enum(TIPOS_DE_VINCULO).optional(),
    vinculoId: idSchema.optional(),
  })
  .refine((filtros) => (filtros.vinculoTipo === undefined) === (filtros.vinculoId === undefined), {
    message: 'Informe o tipo e o ID do vínculo juntos.',
    path: ['vinculoId'],
  });
export type ListarTarefasQuery = z.input<typeof listarTarefasQuerySchema>;
export type ListarTarefasQueryValidada = z.output<typeof listarTarefasQuerySchema>;

export const tarefaSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  descricao: z.string().nullable(),
  prioridade: z.enum(PRIORIDADES_DA_TAREFA),
  estado: z.enum(ESTADOS_DA_TAREFA),
  prazo: z.string().nullable(),
  /** Prazo antes de hoje com a tarefa aberta (calculado no fuso da unidade). */
  vencida: z.boolean(),
  responsavelId: z.uuid().nullable(),
  vinculo: z.object({ tipo: z.enum(TIPOS_DE_VINCULO), id: z.uuid() }).nullable(),
  resultado: z.string().nullable(),
  concluidaEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Tarefa = z.infer<typeof tarefaSchema>;

export const resumoTarefasSchema = z.object({
  abertas: z.number().int(),
  /** O indicador "tarefas vencidas" do painel. */
  vencidas: z.number().int(),
  vencemHoje: z.number().int(),
  concluidasNoMes: z.number().int(),
  porEstado: z.array(z.object({ estado: z.enum(ESTADOS_DA_TAREFA), quantidade: z.number().int() })),
});
export type ResumoTarefas = z.infer<typeof resumoTarefasSchema>;
