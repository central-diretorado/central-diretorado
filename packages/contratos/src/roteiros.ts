/**
 * Contrato do PASSO A PASSO (tela 06): roteiros guiados, como no relatório de 19/12/2026 ("módulo de roteiros com
 * checklist, responsável, prazo e progresso por pessoa, reaproveitando tarefas e trilhas que já existem"). Regras e
 * decisões: docs/servicos/execucao.md#passo-a-passo e docs/adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md.
 *
 * - O ROTEIRO é um modelo de etapas da unidade. Cada etapa tem título, quem faz e o prazo em dias corridos a partir
 *   do início ("hoje" = dia 0). O roteiro começa vazio: a diretora cadastra os dela.
 * - APLICAR o roteiro a uma pessoa (consultora, potencial ou a própria unidade) cria uma TAREFA por etapa, com
 *   responsável e prazo. O checklist é a lista dessas tarefas, sem módulo paralelo: marcar a etapa é concluir a
 *   tarefa, e o progresso é etapas concluídas ÷ total.
 * - Uma aplicação ativa por roteiro e por pessoa. Aplicar de novo só depois de concluir ou cancelar a anterior.
 * - Mudar o roteiro depois não muda o que já foi aplicado: as tarefas já existem.
 * - Pessoas e consultoras ficam guardadas só pelo ID (ADR 0021). O nome vem, na tela, do serviço dono do dado.
 */
import { z } from './zod.js';
import { idSchema } from './comum.js';
import { textoOpcional } from './consultoras.js';
import { tarefaSchema } from './tarefas.js';
import { TIPOS_DE_VINCULO, vinculoSchema } from './vinculos.js';

/** Limites que deixam as listas com tamanho conhecido, sem paginação (ver a ADR). */
export const MAXIMO_DE_ROTEIROS_POR_UNIDADE = 30;
export const MAXIMO_DE_ETAPAS_DO_ROTEIRO = 30;
/** O prazo da etapa vai até um ano depois do início. */
export const MAXIMO_DE_DIAS_DO_PRAZO = 365;
/** Aplicações devolvidas de uma vez, as mais recentes primeiro. */
export const MAXIMO_DE_APLICACOES_NA_LISTA = 200;

/**
 * Quem faz a etapa. Vira o responsável da tarefa:
 * - diretora: a pessoa que aplicou o roteiro (diretora ou administradora);
 * - consultora: a consultora a quem o roteiro foi aplicado, mesmo sem login;
 * - as_duas: a consultora é a responsável, e quem aplicou acompanha.
 */
export const QUEM_FAZ_A_ETAPA = ['diretora', 'consultora', 'as_duas'] as const;
export type QuemFazAEtapa = (typeof QUEM_FAZ_A_ETAPA)[number];
export const ROTULOS_DE_QUEM_FAZ: Readonly<Record<QuemFazAEtapa, string>> = {
  diretora: 'Diretora',
  consultora: 'Consultora',
  as_duas: 'Consultora e diretora',
};

/** Etapa de um roteiro. O ID é dado pelo servidor. */
export const etapaDoRoteiroSchema = z.strictObject({
  titulo: z.string().trim().min(2, 'Informe o título da etapa.').max(200),
  quemFaz: z.enum(QUEM_FAZ_A_ETAPA, { error: 'Diga quem faz a etapa.' }),
  /** Dias corridos depois do início: 0 = no dia do início ("hoje"), 1 = no dia seguinte. */
  prazoEmDias: z
    .number()
    .int('Use um número inteiro de dias.')
    .min(0, 'O prazo não pode ser antes do início.')
    .max(MAXIMO_DE_DIAS_DO_PRAZO, `O prazo vai até ${MAXIMO_DE_DIAS_DO_PRAZO} dias depois do início.`),
});
export type EtapaDoRoteiroEntrada = z.input<typeof etapaDoRoteiroSchema>;
export type EtapaDoRoteiroValidada = z.output<typeof etapaDoRoteiroSchema>;

/** Leva a etapa para outra posição da lista (1 = primeira). Posição além do fim vira a última. */
export const moverEtapaDoRoteiroSchema = z.strictObject({
  posicao: z.number().int().min(1, 'Posição inválida.').max(MAXIMO_DE_ETAPAS_DO_ROTEIRO, 'Posição inválida.'),
});
export type MoverEtapaDoRoteiro = z.input<typeof moverEtapaDoRoteiroSchema>;
export type MoverEtapaDoRoteiroValidado = z.output<typeof moverEtapaDoRoteiroSchema>;

const etapaDoRoteiroSaidaSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  quemFaz: z.enum(QUEM_FAZ_A_ETAPA),
  prazoEmDias: z.number().int(),
});
export type EtapaDoRoteiro = z.infer<typeof etapaDoRoteiroSaidaSchema>;

const camposDoRoteiro = {
  nome: z.string().trim().min(2, 'Informe o nome do roteiro.').max(100),
  descricao: textoOpcional(1000),
};

export const criarRoteiroSchema = z.strictObject(camposDoRoteiro);
export type CriarRoteiro = z.input<typeof criarRoteiroSchema>;
export type CriarRoteiroValidado = z.output<typeof criarRoteiroSchema>;

export const atualizarRoteiroSchema = z
  .strictObject(camposDoRoteiro)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarRoteiro = z.input<typeof atualizarRoteiroSchema>;
export type AtualizarRoteiroValidado = z.output<typeof atualizarRoteiroSchema>;

export const listarRoteirosQuerySchema = z.strictObject({
  /** "ativos" (padrão) esconde os arquivados. */
  situacao: z.enum(['ativos', 'arquivados', 'todos']).default('ativos'),
});
export type ListarRoteirosQuery = z.input<typeof listarRoteirosQuerySchema>;
export type ListarRoteirosQueryValidada = z.output<typeof listarRoteirosQuerySchema>;

export const roteiroSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  descricao: z.string().nullable(),
  etapas: z.array(etapaDoRoteiroSaidaSchema),
  /** Aplicações em andamento deste roteiro. */
  aplicacoesAtivas: z.number().int(),
  arquivadoEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Roteiro = z.infer<typeof roteiroSchema>;

/** Ativa enquanto houver etapa em aberto; concluída quando a última é concluída; cancelada pelo cancelamento. */
export const ESTADOS_DA_APLICACAO = ['ativa', 'concluida', 'cancelada'] as const;
export type EstadoDaAplicacao = (typeof ESTADOS_DA_APLICACAO)[number];
export const ROTULOS_DOS_ESTADOS_DA_APLICACAO: Readonly<Record<EstadoDaAplicacao, string>> = {
  ativa: 'Em andamento',
  concluida: 'Concluído',
  cancelada: 'Cancelado',
};

/** Motivos de cancelamento, em lista fechada. */
export const MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO = [
  'aplicado_por_engano',
  'nao_se_aplica_mais',
  'trocado_por_outro_roteiro',
] as const;
export type MotivoDoCancelamentoDaAplicacao = (typeof MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO)[number];
export const ROTULOS_DOS_MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO: Readonly<
  Record<MotivoDoCancelamentoDaAplicacao, string>
> = {
  aplicado_por_engano: 'Aplicado por engano',
  nao_se_aplica_mais: 'Não se aplica mais à pessoa',
  trocado_por_outro_roteiro: 'Trocado por outro roteiro',
};

/**
 * Aplica o roteiro. `vinculo` é a pessoa (consultora ou potencial) ou `null` para a própria unidade (ex.: "Fechamento
 * do mês"); vai sempre explícito, para ninguém aplicar à unidade sem querer. Sem início, vale hoje no fuso da unidade.
 */
export const aplicarRoteiroSchema = z.strictObject({
  vinculo: vinculoSchema.nullable(),
  inicio: z.iso.date('Data inválida.').optional(),
});
export type AplicarRoteiro = z.input<typeof aplicarRoteiroSchema>;
export type AplicarRoteiroValidado = z.output<typeof aplicarRoteiroSchema>;

/** Cancela o passo a passo: as etapas em aberto são canceladas, e as concluídas ficam. */
export const cancelarAplicacaoSchema = z.strictObject({
  motivo: z.enum(MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO, { error: 'Escolha o motivo do cancelamento.' }),
});
export type CancelarAplicacao = z.input<typeof cancelarAplicacaoSchema>;
export type CancelarAplicacaoValidado = z.output<typeof cancelarAplicacaoSchema>;

export const listarAplicacoesQuerySchema = z
  .strictObject({
    /** Um estado ou "todas". Padrão: as ativas. */
    estado: z.enum([...ESTADOS_DA_APLICACAO, 'todas']).default('ativa'),
    roteiroId: idSchema.optional(),
    /** A pessoa: consultora ou potencial. Para as da unidade, `vinculoTipo=unidade`, sem ID. */
    vinculoTipo: z.enum([...TIPOS_DE_VINCULO, 'unidade']).optional(),
    vinculoId: idSchema.optional(),
  })
  .refine(
    (filtros) =>
      filtros.vinculoTipo === 'unidade'
        ? filtros.vinculoId === undefined
        : (filtros.vinculoTipo === undefined) === (filtros.vinculoId === undefined),
    { message: 'Informe o tipo e o ID da pessoa juntos (a unidade vai sem ID).', path: ['vinculoId'] },
  );
export type ListarAplicacoesQuery = z.input<typeof listarAplicacoesQuerySchema>;
export type ListarAplicacoesQueryValidada = z.output<typeof listarAplicacoesQuerySchema>;

/** Andamento calculado das tarefas, na leitura. */
const progressoSchema = z.object({
  /** Etapas do passo a passo (tarefas criadas na aplicação). */
  total: z.number().int(),
  concluidas: z.number().int(),
  /** Em aberto com o prazo antes de hoje (no fuso da unidade). */
  vencidas: z.number().int(),
});
export type ProgressoDaAplicacao = z.infer<typeof progressoSchema>;

export const resumoDaAplicacaoSchema = z.object({
  id: z.uuid(),
  roteiroId: z.uuid(),
  /** Nome atual do roteiro de origem (o roteiro nunca é apagado). */
  nomeDoRoteiro: z.string(),
  /** A pessoa a quem foi aplicado, ou `null` para a própria unidade. */
  vinculo: z.object({ tipo: z.enum(TIPOS_DE_VINCULO), id: z.uuid() }).nullable(),
  inicio: z.string(),
  estado: z.enum(ESTADOS_DA_APLICACAO),
  concluidaEm: z.string().nullable(),
  canceladaEm: z.string().nullable(),
  motivoDoCancelamento: z.enum(MOTIVOS_DO_CANCELAMENTO_DA_APLICACAO).nullable(),
  progresso: progressoSchema,
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type ResumoDaAplicacao = z.infer<typeof resumoDaAplicacaoSchema>;

/** A aplicação com o checklist: as tarefas, na ordem das etapas. */
export const aplicacaoSchema = resumoDaAplicacaoSchema.extend({
  etapas: z.array(tarefaSchema),
});
export type AplicacaoDeRoteiro = z.infer<typeof aplicacaoSchema>;

/** Porcentagem inteira das etapas concluídas (0 quando não há etapas). */
export function porcentagemConcluida(progresso: Pick<ProgressoDaAplicacao, 'total' | 'concluidas'>): number {
  return progresso.total === 0 ? 0 : Math.floor((progresso.concluidas / progresso.total) * 100);
}
