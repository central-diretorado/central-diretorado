/**
 * Contrato das TAREFAS (tela 07): central de prioridades com controle de conclusão e histórico.
 * Regras e decisões: docs/servicos/execucao.md#tarefas.
 *
 * - Responsável e vínculo ficam guardados só pelo ID (ADR 0021). O nome vem, na tela, do serviço dono do
 *   dado: a identidade para pessoas; a equipe para consultoras e potenciais.
 * - O responsável é uma pessoa com acesso à unidade (`responsavelId`) OU uma consultora da equipe
 *   (`responsavelConsultoraId`), que pode ainda não ter login: um dos dois, nunca os dois. O acompanhante é uma
 *   pessoa com acesso que segue a tarefa sem ser a responsável (ADR 0035).
 * - Concluir e reabrir têm rotas próprias. Tarefa concluída ou cancelada é somente leitura até ser reaberta,
 *   e o histórico de alterações guarda cada passo.
 * - A tarefa que nasce de um roteiro do passo a passo (`aplicacaoDeRoteiroId`) segue as regras do roteiro: não
 *   muda de vínculo e só é cancelada junto com o passo a passo (docs/servicos/execucao.md#passo-a-passo).
 */
import { z } from './zod.js';
import { idSchema, ordenacaoQuerySchema, paginacaoQuerySchema } from './comum.js';
import { dataOpcionalSchema, textoOpcional } from './consultoras.js';
import { TIPOS_DE_VINCULO, vinculoSchema } from './vinculos.js';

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

const campos = {
  titulo: z.string().trim().min(2, 'Informe o título.').max(200),
  descricao: textoOpcional(2000),
  prioridade: z.enum(PRIORIDADES_DA_TAREFA, { error: 'Prioridade inválida.' }),
  prazo: dataOpcionalSchema,
  /**
   * Pessoa com acesso à unidade (conta da identidade). Sem informar, ao criar, é quem cria, a não ser que a
   * responsável seja uma consultora.
   */
  responsavelId: idSchema.nullable().optional(),
  /** Consultora da equipe responsável pela tarefa, com ou sem login. No lugar de `responsavelId`, nunca junto. */
  responsavelConsultoraId: idSchema.nullable().optional(),
  /** Pessoa com acesso à unidade que acompanha a tarefa (ex.: a diretora numa etapa "as duas" do passo a passo). */
  acompanhanteId: idSchema.nullable().optional(),
  vinculo: vinculoSchema.nullable().optional(),
};

/** A tarefa tem uma responsável só: a pessoa com acesso ou a consultora. */
const umResponsavelSo = (dados: { responsavelId?: string | null; responsavelConsultoraId?: string | null }) =>
  !dados.responsavelId || !dados.responsavelConsultoraId;
const mensagemDoResponsavel = {
  message: 'Escolha uma responsável só: a pessoa com acesso ou a consultora.',
  path: ['responsavelConsultoraId'],
};

export const criarTarefaSchema = z
  .strictObject({
    ...campos,
    prioridade: campos.prioridade.default('media'),
    estado: z.enum(ESTADOS_ABERTOS, { error: 'Estado inválido.' }).default('pendente'),
  })
  .refine(umResponsavelSo, mensagemDoResponsavel);
export type CriarTarefa = z.input<typeof criarTarefaSchema>;
export type CriarTarefaValidada = z.output<typeof criarTarefaSchema>;

/**
 * Edição. Informar uma responsável tira a outra: `responsavelId` limpa a consultora e `responsavelConsultoraId`
 * limpa a pessoa com acesso (o serviço completa o que o corpo não diz).
 */
export const atualizarTarefaSchema = z
  .strictObject({ ...campos, estado: z.enum(ESTADOS_EDITAVEIS, { error: 'Estado inválido.' }) })
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.')
  .refine(umResponsavelSo, mensagemDoResponsavel);
export type AtualizarTarefa = z.input<typeof atualizarTarefaSchema>;
export type AtualizarTarefaValidada = z.output<typeof atualizarTarefaSchema>;

/** Concluir: "marcar tarefa, registrar resultado e data" (PDF). Sem data, vale hoje; no futuro, não. */
export const concluirTarefaSchema = z.strictObject({
  resultado: textoOpcional(2000),
  concluidaEm: z.iso.date('Data inválida.').optional(),
});
export type ConcluirTarefa = z.input<typeof concluirTarefaSchema>;
export type ConcluirTarefaValidada = z.output<typeof concluirTarefaSchema>;

/** Colunas que a lista de tarefas ordena. A prioridade vai de alta a baixa, não em ordem alfabética. */
export const COLUNAS_ORDENAVEIS_DE_TAREFAS = ['prazo', 'prioridade', 'titulo'] as const;

export const listarTarefasQuerySchema = z
  .strictObject({
    ...paginacaoQuerySchema.shape,
    ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DE_TAREFAS).shape,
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
  responsavelConsultoraId: z.uuid().nullable(),
  acompanhanteId: z.uuid().nullable(),
  vinculo: z.object({ tipo: z.enum(TIPOS_DE_VINCULO), id: z.uuid() }).nullable(),
  /** O passo a passo de que a tarefa é uma etapa, quando nasceu de um roteiro. */
  aplicacaoDeRoteiroId: z.uuid().nullable(),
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
