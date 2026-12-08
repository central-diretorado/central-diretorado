/**
 * Metas na web (tela 11): mês da URL, rótulo do mês, números do formulário e de onde vem cada realizado.
 * As regras vêm de `@central/contratos`; o serviço de desenvolvimento guarda as metas e o fechamento, e os números
 * do momento (inícios, ativas e A3) vêm da equipe, lidos na hora (ADR 0021 e 0027).
 */
import {
  INDICADORES_DE_META,
  mesSchema,
  STATUS_ATIVOS,
  type IndicadorDeMeta,
  type MesDeMetas,
  type ResumoConsultoras,
  type ResumoPotenciais,
} from '@central/contratos';
import { contarComStatus } from './status-oficial';

const NOMES_DOS_MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

/** Mês da URL (AAAA-MM). Valor inválido ou ausente vira o mês atual. */
export function lerMesDaUrl(texto: string, mesAtual: string): string {
  return mesSchema.safeParse(texto).success ? texto : mesAtual;
}

/** "2026-12" -> "dezembro de 2026". */
export function formatarMes(mes: string): string {
  const [ano, numero] = mes.split('-');
  const nome = NOMES_DOS_MESES[Number(numero) - 1];
  return nome && ano ? `${nome} de ${ano}` : mes;
}

/** Número com separador de milhar ("10.000"); vazio vira "—". */
export function formatarNumero(valor: number | null | undefined): string {
  return valor === null || valor === undefined ? '—' : valor.toLocaleString('pt-BR');
}

/**
 * Texto de um campo numérico do formulário para o corpo da API: vazio vira `null` (sem meta, sem dado). Aceita
 * número inteiro com ou sem separador de milhar ("10000" ou "10.000"). Qualquer outra coisa vira `NaN`, e o schema
 * recusa com a mensagem do campo.
 */
export function numeroDoCampo(texto: string | undefined): number | null {
  const limpo = (texto ?? '').trim();
  if (limpo === '') return null;
  if (/^\d+$/.test(limpo)) return Number(limpo);
  if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) return Number(limpo.replace(/\./g, ''));
  return Number.NaN;
}

/** Quanto da meta foi feito, em porcentagem inteira. Sem meta (ou meta zero) não há porcentagem. */
export function porcentagemDaMeta(realizado: number | null, meta: number | null): number | null {
  if (realizado === null || meta === null || meta === 0) return null;
  return Math.round((realizado / meta) * 100);
}

/** Inícios, ativas e A3 do momento: os mesmos números do painel (ativas = A1 + A2 + A3 do cadastro). */
export interface NumerosDoMomento {
  inicios: number;
  ativas: number;
  a3: number;
}

/** Junta os resumos da equipe. Sem um deles (sem permissão ou fora do ar), não há números do momento. */
export function numerosDoMomento(
  consultoras: ResumoConsultoras | null | undefined,
  potenciais: ResumoPotenciais | null | undefined,
): NumerosDoMomento | null {
  if (!consultoras || !potenciais) return null;
  return {
    inicios: potenciais.iniciosNoMes,
    ativas: contarComStatus(consultoras.porStatus, STATUS_ATIVOS),
    a3: contarComStatus(consultoras.porStatus, ['A3']),
  };
}

export type FonteDoRealizado = 'fechamento' | 'momento' | 'digitado' | 'sem_dado';

export const ROTULOS_DAS_FONTES: Readonly<Record<FonteDoRealizado, string>> = {
  fechamento: 'Confirmado no fechamento do mês',
  momento: 'Números de agora (cadastro e funil)',
  digitado: 'Digitado a partir do relatório oficial',
  sem_dado: 'Sem dado',
};

export interface Realizado {
  valor: number | null;
  fonte: FonteDoRealizado;
}

/**
 * O realizado de cada indicador e de onde ele vem:
 * - mês fechado: o que foi confirmado no fechamento;
 * - mês aberto: os pontos digitados e, só no mês atual, inícios, ativas e A3 do momento (os números de um mês
 *   passado não fechado não existem mais: o cadastro só tem o status de hoje).
 */
export function realizadosDoMes(mes: MesDeMetas, momento: NumerosDoMomento | null): Record<IndicadorDeMeta, Realizado> {
  const fechado = mes.fechadoEm !== null;
  const realizado = (indicador: Exclude<IndicadorDeMeta, 'pontos'>): Realizado => {
    if (fechado) return { valor: mes[indicador], fonte: 'fechamento' };
    if (momento) return { valor: momento[indicador], fonte: 'momento' };
    return { valor: null, fonte: 'sem_dado' };
  };
  return {
    pontos:
      mes.pontos === null
        ? { valor: null, fonte: 'sem_dado' }
        : { valor: mes.pontos, fonte: fechado ? 'fechamento' : 'digitado' },
    inicios: realizado('inicios'),
    ativas: realizado('ativas'),
    a3: realizado('a3'),
  };
}

const CAMPOS_DAS_METAS: Readonly<Record<IndicadorDeMeta, keyof MesDeMetas>> = {
  pontos: 'metaPontos',
  inicios: 'metaInicios',
  ativas: 'metaAtivas',
  a3: 'metaA3',
};

/** A meta gravada de um indicador. */
export function metaDe(mes: MesDeMetas, indicador: IndicadorDeMeta): number | null {
  const valor = mes[CAMPOS_DAS_METAS[indicador]];
  return typeof valor === 'number' ? valor : null;
}

/** Diz se o mês tem alguma meta gravada. */
export function temAlgumaMeta(mes: MesDeMetas): boolean {
  return INDICADORES_DE_META.some((indicador) => metaDe(mes, indicador) !== null);
}
