/**
 * Contrato da REATIVAÇÃO: recuperação da base de consultoras inativas (tela 04 da especificação).
 * Regras e decisões: docs/servicos/equipe.md#reativação e docs/adr/0025-reativacao-confirmada-pelo-status-oficial.md.
 *
 * - QUEM entra na base e QUAIS status confirmam a reativação são configurados por unidade. A diretora confirmou a
 *   regra em 05/12/2026 (REGRA_CONFIRMADA_DA_REATIVACAO), que vem preenchida na tela enquanto a unidade não salva
 *   a sua; sem configuração salva, a base fica vazia e nada é confirmado.
 * - Conversa não reativa ninguém (critério de aceite do PDF): o acompanhamento só vira "reativada" quando o
 *   status oficial da consultora muda para um dos status ativos configurados. Não existe rota para isso.
 * - Contatos são somente acréscimo, como no funil de potenciais.
 * - Objetos de entrada são estritos: campo desconhecido é recusado (ex.: `situacao` no PATCH).
 */
import { z } from './zod.js';
import { idSchema, ordenacaoQuerySchema, paginacaoQuerySchema } from './comum.js';
import {
  dataOpcionalSchema,
  MAXIMO_DE_STATUS_POR_LISTA,
  STATUS_ATIVOS,
  statusOficialSchema,
  textoOpcional,
} from './consultoras.js';
import { CANAIS_DE_CONTATO } from './potenciais.js';

/** Etapas do plano de ação, na ordem do PDF: contato, retorno, orientação de pedido, treinamento e acompanhamento. */
export const ETAPAS_DA_REATIVACAO = [
  'contato',
  'retorno',
  'orientacao_de_pedido',
  'treinamento',
  'acompanhamento',
] as const;
export type EtapaDaReativacao = (typeof ETAPAS_DA_REATIVACAO)[number];

export const ROTULOS_DAS_ETAPAS_DA_REATIVACAO: Readonly<Record<EtapaDaReativacao, string>> = {
  contato: 'Contato',
  retorno: 'Retorno',
  orientacao_de_pedido: 'Orientação de pedido',
  treinamento: 'Treinamento',
  acompanhamento: 'Acompanhamento',
};

/**
 * Situação do acompanhamento. "reativada" só é alcançada pela mudança do status oficial (não há rota para ela);
 * "encerrada" é o fim sem reativação, com motivo. As duas são finais: para tentar de novo, abre-se outro
 * acompanhamento, e o anterior continua no histórico.
 */
export const SITUACOES_DA_REATIVACAO = ['em_andamento', 'reativada', 'encerrada'] as const;
export type SituacaoDaReativacao = (typeof SITUACOES_DA_REATIVACAO)[number];

export const ROTULOS_DAS_SITUACOES_DA_REATIVACAO: Readonly<Record<SituacaoDaReativacao, string>> = {
  em_andamento: 'Em andamento',
  reativada: 'Reativada',
  encerrada: 'Encerrada sem reativação',
};

/** Resultado de um contato. "Pedido confirmado" fica no histórico, mas NÃO reativa: quem confirma é o status oficial. */
export const RESULTADOS_DO_CONTATO_DE_REATIVACAO = [
  'sem_retorno',
  'retornou',
  'pedido_confirmado',
  'sem_interesse',
] as const;
export type ResultadoDoContatoDeReativacao = (typeof RESULTADOS_DO_CONTATO_DE_REATIVACAO)[number];

export const ROTULOS_DOS_RESULTADOS_DA_REATIVACAO: Readonly<Record<ResultadoDoContatoDeReativacao, string>> = {
  sem_retorno: 'Sem retorno',
  retornou: 'Retornou',
  pedido_confirmado: 'Pedido confirmado',
  sem_interesse: 'Sem interesse',
};

/**
 * Regra confirmada pela diretora em 05/12/2026: entram na base as inativas (P1 a P3) e as terminadas (T), que também
 * podem voltar; as ativas (A1 a A3) confirmam a reativação. "APN" é só o rótulo interno dessa base.
 * Preenche o formulário da unidade que ainda não salvou a configuração, mas nunca é aplicada sozinha: vale o que a
 * unidade salvar, e a gravação fica no histórico de alterações.
 */
export const REGRA_CONFIRMADA_DA_REATIVACAO = {
  statusElegiveis: ['P1', 'P2', 'P3', 'T'],
  statusAtivos: STATUS_ATIVOS,
} as const;

const listaDeStatusSchema = z
  .array(statusOficialSchema)
  .max(MAXIMO_DE_STATUS_POR_LISTA, `Informe no máximo ${MAXIMO_DE_STATUS_POR_LISTA} status.`)
  // Sem repetição e em ordem: a mesma configuração é sempre gravada do mesmo jeito.
  .transform((lista) => [...new Set(lista)].sort());

/**
 * Configuração da unidade. Um status não pode estar nas duas listas: ele colocaria a consultora na base e, ao
 * mesmo tempo, confirmaria a reativação dela. O banco tem a mesma regra (CHECK), para o caso de erro no código.
 */
export const salvarConfiguracaoDaReativacaoSchema = z
  .strictObject({ statusElegiveis: listaDeStatusSchema, statusAtivos: listaDeStatusSchema })
  .refine((dados) => !dados.statusElegiveis.some((status) => dados.statusAtivos.includes(status)), {
    error: 'Um status não pode, ao mesmo tempo, colocar a consultora na base e confirmar a reativação.',
    path: ['statusAtivos'],
  });
export type SalvarConfiguracaoDaReativacao = z.input<typeof salvarConfiguracaoDaReativacaoSchema>;
export type SalvarConfiguracaoDaReativacaoValidada = z.output<typeof salvarConfiguracaoDaReativacaoSchema>;

export const configuracaoDaReativacaoSchema = z.object({
  statusElegiveis: z.array(z.string()),
  statusAtivos: z.array(z.string()),
  /** As duas listas preenchidas. Antes disso, a base fica vazia e nenhuma reativação é confirmada. */
  configurada: z.boolean(),
  /** null = a unidade ainda não salvou nenhuma configuração. */
  atualizadoEm: z.string().nullable(),
});
export type ConfiguracaoDaReativacao = z.infer<typeof configuracaoDaReativacaoSchema>;

const etapaSchema = z.enum(ETAPAS_DA_REATIVACAO, { error: 'Etapa inválida.' });

/** Abre um acompanhamento (plano de ação) para uma consultora da base. A situação começa "em andamento". */
export const iniciarAcompanhamentoSchema = z.strictObject({
  consultoraId: idSchema,
  etapa: etapaSchema.default('contato'),
  proximaAcao: textoOpcional(200),
  proximoContatoEm: dataOpcionalSchema,
  observacoes: textoOpcional(2000),
});
export type IniciarAcompanhamento = z.input<typeof iniciarAcompanhamentoSchema>;
export type IniciarAcompanhamentoValidado = z.output<typeof iniciarAcompanhamentoSchema>;

/** Só o plano muda por aqui; a situação muda pelo encerramento ou pela confirmação do status oficial. */
export const atualizarAcompanhamentoSchema = z
  .strictObject({
    etapa: etapaSchema,
    proximaAcao: textoOpcional(200),
    proximoContatoEm: dataOpcionalSchema,
    observacoes: textoOpcional(2000),
  })
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarAcompanhamento = z.input<typeof atualizarAcompanhamentoSchema>;
export type AtualizarAcompanhamentoValidado = z.output<typeof atualizarAcompanhamentoSchema>;

/** Fim sem reativação (ex.: "sem interesse em voltar"). O motivo é obrigatório e fica no histórico. */
export const encerrarAcompanhamentoSchema = z.strictObject({
  motivo: z.string().trim().min(3, 'Informe o motivo do encerramento.').max(500),
});
export type EncerrarAcompanhamento = z.input<typeof encerrarAcompanhamentoSchema>;
export type EncerrarAcompanhamentoValidado = z.output<typeof encerrarAcompanhamentoSchema>;

/**
 * Registro de contato ("Registrar retorno" do PDF). Grava a interação e, se vierem, atualiza a etapa, a próxima
 * ação e o próximo contato do acompanhamento na mesma transação. Quem registrou vem do token, nunca do corpo.
 */
export const registrarContatoDeReativacaoSchema = z.strictObject({
  /** Dia do contato; sem ele, vale hoje. Não pode ser no futuro. */
  ocorridoEm: z.iso.date('Data inválida.').optional(),
  canal: z.enum(CANAIS_DE_CONTATO, { error: 'Escolha o canal do contato.' }),
  resultado: z.enum(RESULTADOS_DO_CONTATO_DE_REATIVACAO, { error: 'Resultado inválido.' }).nullable().optional(),
  resposta: textoOpcional(500),
  etapa: etapaSchema.optional(),
  proximaAcao: textoOpcional(200),
  proximoContatoEm: dataOpcionalSchema,
});
export type RegistrarContatoDeReativacao = z.input<typeof registrarContatoDeReativacaoSchema>;
export type RegistrarContatoDeReativacaoValidado = z.output<typeof registrarContatoDeReativacaoSchema>;

const referenciaSchema = z.object({ id: z.uuid(), nome: z.string() });

export const acompanhamentoDeReativacaoSchema = z.object({
  id: z.uuid(),
  consultora: z.object({
    id: z.uuid(),
    nome: z.string(),
    codigoMk: z.string().nullable(),
    statusOficial: z.string().nullable(),
    arquivada: z.boolean(),
  }),
  etapa: z.enum(ETAPAS_DA_REATIVACAO),
  situacao: z.enum(SITUACOES_DA_REATIVACAO),
  proximaAcao: z.string().nullable(),
  proximoContatoEm: z.string().nullable(),
  ultimoContatoEm: z.string().nullable(),
  /** Próximo contato antes de hoje com o acompanhamento em andamento (calculado no fuso da unidade). */
  retornoAtrasado: z.boolean(),
  observacoes: z.string().nullable(),
  iniciadoEm: z.string(),
  reativadaEm: z.string().nullable(),
  /** Status oficial que confirmou a reativação (ex.: "A1"). */
  statusConfirmado: z.string().nullable(),
  encerradaEm: z.string().nullable(),
  motivoDoEncerramento: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type AcompanhamentoDeReativacao = z.infer<typeof acompanhamentoDeReativacaoSchema>;

export const listarAcompanhamentosQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  situacao: z.enum([...SITUACOES_DA_REATIVACAO, 'todas']).default('em_andamento'),
  /** Os acompanhamentos de uma consultora (o histórico dela). */
  consultoraId: idSchema.optional(),
  /** Só os com retorno atrasado (próximo contato antes de hoje, em andamento). */
  atrasados: z.stringbool().optional(),
  /** Só as reativadas no mês corrente: a lista por trás do indicador "Reativadas no mês". */
  reativadasNoMes: z.stringbool().optional(),
});
export type ListarAcompanhamentosQuery = z.input<typeof listarAcompanhamentosQuerySchema>;
export type ListarAcompanhamentosQueryValidada = z.output<typeof listarAcompanhamentosQuerySchema>;

/**
 * A BASE: consultoras não arquivadas com status oficial entre os elegíveis da unidade ("Base elegível" do PDF),
 * com o acompanhamento em andamento, se houver.
 */
/** Colunas que a base da reativação ordena: as da tabela, com o próximo contato do acompanhamento em andamento. */
export const COLUNAS_ORDENAVEIS_DA_BASE_DA_REATIVACAO = [
  'nome',
  'statusOficial',
  'ultimoContatoEm',
  'proximoContatoEm',
] as const;

export const listarBaseDaReativacaoQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DA_BASE_DA_REATIVACAO).shape,
  busca: z.string().trim().max(100).optional(),
  /** "Filtro de status" do PDF: um dos status elegíveis. */
  status: statusOficialSchema.optional(),
  acompanhamento: z.enum(['todas', 'em_andamento', 'sem_acompanhamento']).default('todas'),
  /** Só quem tem acompanhamento com retorno atrasado. */
  atrasados: z.stringbool().optional(),
});
export type ListarBaseDaReativacaoQuery = z.input<typeof listarBaseDaReativacaoQuerySchema>;
export type ListarBaseDaReativacaoQueryValidada = z.output<typeof listarBaseDaReativacaoQuerySchema>;

export const itemDaBaseDaReativacaoSchema = z.object({
  consultora: z.object({
    id: z.uuid(),
    nome: z.string(),
    codigoMk: z.string().nullable(),
    statusOficial: z.string(),
  }),
  /** Último contato de reativação com ela, em qualquer acompanhamento (o atual ou os anteriores). */
  ultimoContatoEm: z.string().nullable(),
  acompanhamento: z
    .object({
      id: z.uuid(),
      etapa: z.enum(ETAPAS_DA_REATIVACAO),
      proximaAcao: z.string().nullable(),
      proximoContatoEm: z.string().nullable(),
      retornoAtrasado: z.boolean(),
    })
    .nullable(),
});
export type ItemDaBaseDaReativacao = z.infer<typeof itemDaBaseDaReativacaoSchema>;

export const interacaoDeReativacaoSchema = z.object({
  id: z.uuid(),
  ocorridoEm: z.string(),
  canal: z.enum(CANAIS_DE_CONTATO),
  resultado: z.enum(RESULTADOS_DO_CONTATO_DE_REATIVACAO).nullable(),
  resposta: z.string().nullable(),
  /** Etapa definida neste contato (null = não mudou). */
  etapaNova: z.enum(ETAPAS_DA_REATIVACAO).nullable(),
  proximaAcao: z.string().nullable(),
  proximoContatoEm: z.string().nullable(),
  registradaPor: referenciaSchema.nullable(),
  criadoEm: z.string(),
});
export type InteracaoDeReativacao = z.infer<typeof interacaoDeReativacaoSchema>;

/** Os indicadores da tela 04: base elegível, em contato (plano de ação) e reativadas no mês. */
export const resumoDaReativacaoSchema = z.object({
  configurada: z.boolean(),
  baseElegivel: z.number().int(),
  emContato: z.number().int(),
  retornosAtrasados: z.number().int(),
  reativadasNoMes: z.number().int(),
});
export type ResumoDaReativacao = z.infer<typeof resumoDaReativacaoSchema>;
