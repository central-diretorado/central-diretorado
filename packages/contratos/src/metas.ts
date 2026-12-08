/**
 * Contrato das METAS (tela 11): a meta e o realizado de cada mês da unidade, o fechamento do mês e os marcos de
 * carreira. Regras e decisões: docs/servicos/desenvolvimento.md e docs/adr/0027-metas-com-fechamento-mensal.md.
 *
 * - Critério de aceite do PDF: "não apresentar elegibilidade oficial com dados incompletos". O sistema não calcula
 *   qualificação, Diretoria nem Carro Rosa: os critérios de carreira ainda não foram confirmados no regulamento
 *   (docs/requisitos/pendencias.md). As metas são números que a unidade define, e os marcos têm o critério em texto.
 * - Mês sem nada gravado volta vazio (todos os números nulos), sem 404: "sem meta" é o padrão, como o "sem
 *   registro" da Universidade MK.
 * - Realizado: os pontos são digitados (até a importação do Em Sintonia). Inícios, ativas e A3 são gravados no
 *   FECHAMENTO do mês, com os números confirmados por quem fecha; com o mês aberto, a tela mostra os números do
 *   momento, lidos na equipe.
 */
import { z } from './zod.js';
import { textoOpcional } from './consultoras.js';

/** Os indicadores com meta mensal (tela 11: "pontos, inícios, ativas, A3"). */
export const INDICADORES_DE_META = ['pontos', 'inicios', 'ativas', 'a3'] as const;
export type IndicadorDeMeta = (typeof INDICADORES_DE_META)[number];
export const ROTULOS_DOS_INDICADORES_DE_META: Readonly<Record<IndicadorDeMeta, string>> = {
  pontos: 'Pontos',
  inicios: 'Inícios',
  ativas: 'Ativas (A1 + A2 + A3)',
  a3: 'Em A3',
};

/** Teto de cada número (pega erro de digitação; o Carro Rosa do PDF fala em 60.000 pontos). */
export const MAXIMO_DE_UM_INDICADOR = 10_000_000;

/** Meses entre 2000 e 2099, como os dias da agenda. */
export const PRIMEIRO_MES = '2000-01';
export const ULTIMO_MES = '2099-12';

/** Mês no formato AAAA-MM (no fuso da unidade), entre 2000 e 2099. */
export const mesSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Mês inválido: use AAAA-MM, entre 2000 e 2099.');

/** O mês de hoje (AAAA-MM) a partir do dia de hoje no fuso da unidade (`hojeNoFuso`). */
export function mesDoDia(dia: string): string {
  return dia.slice(0, 7);
}

/** Soma (ou subtrai) meses de um AAAA-MM. Sem Date: não depende de fuso. */
export function somarMeses(mes: string, quantidade: number): string {
  const [ano, numero] = mes.split('-').map(Number) as [number, number];
  const total = ano * 12 + (numero - 1) + quantidade;
  const novoAno = Math.floor(total / 12);
  const novoMes = (total % 12) + 1;
  return `${String(novoAno).padStart(4, '0')}-${String(novoMes).padStart(2, '0')}`;
}

/** Quantos meses o histórico mostra de uma vez, no máximo (três anos). */
export const MAXIMO_DE_MESES_NO_HISTORICO = 36;

const quantidade = z
  .number({ error: 'Informe um número.' })
  .int('Use um número inteiro.')
  .min(0, 'Use zero ou mais.')
  .max(MAXIMO_DE_UM_INDICADOR, 'Número grande demais.');

/** Número que pode ficar vazio (nulo = sem meta, ou sem dado). Ausente no PUT = vazio. */
const quantidadeOpcional = quantidade.nullable().optional();

/**
 * Grava as metas do mês e os pontos realizados (PUT /api/metas/{mes}). Substitui tudo o que estava gravado: campo
 * ausente fica vazio. O histórico de alterações guarda os valores anteriores.
 */
export const gravarMesDeMetasSchema = z.strictObject({
  metaPontos: quantidadeOpcional,
  metaInicios: quantidadeOpcional,
  metaAtivas: quantidadeOpcional,
  metaA3: quantidadeOpcional,
  /** Pontos realizados no mês, digitados a partir do relatório oficial (o sistema não calcula pontos). */
  pontos: quantidadeOpcional,
  observacoes: textoOpcional(1000),
});
export type GravarMesDeMetas = z.input<typeof gravarMesDeMetasSchema>;
export type GravarMesDeMetasValidado = z.output<typeof gravarMesDeMetasSchema>;

/**
 * Fecha o mês: grava o realizado confirmado por quem fecha. Inícios, ativas e A3 são obrigatórios (a tela traz os
 * números do momento, que podem ser corrigidos pelo relatório oficial). Pontos podem ficar sem dado: sem o campo, os
 * pontos já digitados ficam; com `null`, ficam vazios.
 */
export const fecharMesSchema = z.strictObject({
  inicios: quantidade,
  ativas: quantidade,
  a3: quantidade,
  pontos: quantidade.nullable().optional(),
});
export type FecharMes = z.input<typeof fecharMesSchema>;
export type FecharMesValidado = z.output<typeof fecharMesSchema>;

/** Histórico (GET /api/metas). Sem `de` e `ate`, os 12 meses até o atual. No máximo 36 meses. */
export const listarMesesDeMetasQuerySchema = z
  .strictObject({ de: mesSchema.optional(), ate: mesSchema.optional() })
  .refine((filtros) => !filtros.de || !filtros.ate || filtros.de <= filtros.ate, {
    message: 'O mês inicial precisa ser antes do final.',
    path: ['de'],
  });
export type ListarMesesDeMetasQuery = z.input<typeof listarMesesDeMetasQuerySchema>;
export type ListarMesesDeMetasQueryValidada = z.output<typeof listarMesesDeMetasQuerySchema>;

export const mesDeMetasSchema = z.object({
  mes: z.string(),
  metaPontos: z.number().int().nullable(),
  metaInicios: z.number().int().nullable(),
  metaAtivas: z.number().int().nullable(),
  metaA3: z.number().int().nullable(),
  pontos: z.number().int().nullable(),
  /** Realizados gravados no fechamento. Nulos enquanto o mês está aberto. */
  inicios: z.number().int().nullable(),
  ativas: z.number().int().nullable(),
  a3: z.number().int().nullable(),
  observacoes: z.string().nullable(),
  /** Quando o mês foi fechado. Nulo = aberto (ou nada gravado ainda). */
  fechadoEm: z.string().nullable(),
  /** Nulo = nada gravado para o mês. */
  atualizadoEm: z.string().nullable(),
});
export type MesDeMetas = z.infer<typeof mesDeMetasSchema>;

/** O mês vazio: o que a API devolve para um mês sem nada gravado. */
export function mesDeMetasVazio(mes: string): MesDeMetas {
  return {
    mes,
    metaPontos: null,
    metaInicios: null,
    metaAtivas: null,
    metaA3: null,
    pontos: null,
    inicios: null,
    ativas: null,
    a3: null,
    observacoes: null,
    fechadoEm: null,
    atualizadoEm: null,
  };
}

/**
 * Marcos de carreira (qualificação, Diretoria, Carro Rosa...). O critério fica em TEXTO e o alcance é marcado por
 * quem acompanha: o sistema não calcula elegibilidade enquanto os critérios não forem confirmados no regulamento.
 * A lista começa vazia (nenhuma proposta do PDF vira regra sem confirmação).
 */
export const MAXIMO_DE_MARCOS_POR_UNIDADE = 50;

const camposDoMarco = {
  nome: z.string().trim().min(2, 'Informe o nome do marco.').max(100),
  criterio: textoOpcional(1000),
  dataAlvo: z.iso.date('Data inválida.').nullable().optional(),
  /** Dia em que o marco foi alcançado (não pode estar no futuro). Nulo = ainda não alcançado. */
  alcancadoEm: z.iso.date('Data inválida.').nullable().optional(),
  observacoes: textoOpcional(1000),
};

export const criarMarcoSchema = z.strictObject(camposDoMarco);
export type CriarMarco = z.input<typeof criarMarcoSchema>;
export type CriarMarcoValidado = z.output<typeof criarMarcoSchema>;

export const atualizarMarcoSchema = z
  .strictObject(camposDoMarco)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarMarco = z.input<typeof atualizarMarcoSchema>;
export type AtualizarMarcoValidado = z.output<typeof atualizarMarcoSchema>;

export const listarMarcosQuerySchema = z.strictObject({
  /** "ativos" (padrão) esconde os arquivados. */
  situacao: z.enum(['ativos', 'arquivados', 'todos']).default('ativos'),
});
export type ListarMarcosQuery = z.input<typeof listarMarcosQuerySchema>;
export type ListarMarcosQueryValidada = z.output<typeof listarMarcosQuerySchema>;

export const marcoSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  criterio: z.string().nullable(),
  dataAlvo: z.string().nullable(),
  alcancadoEm: z.string().nullable(),
  observacoes: z.string().nullable(),
  arquivadoEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Marco = z.infer<typeof marcoSchema>;
