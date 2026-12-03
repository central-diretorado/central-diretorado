/**
 * Contas de calendário da agenda (tela 08): filtros da URL, período de cada visão, navegação e rótulos.
 * Funções puras, sem `server-only` (testadas em agenda.spec.ts).
 *
 * Os dias são "AAAA-MM-DD" do relógio da unidade (ADR 0024). As contas são feitas em UTC ao meio-dia, como em
 * `somarDias`: o fuso do servidor não muda o dia. A semana começa no domingo, como nos calendários do Brasil.
 */
import {
  ESTADOS_DO_COMPROMISSO,
  PRIMEIRO_DIA_DA_AGENDA,
  TAMANHO_MAXIMO_DE_PAGINA,
  TIPOS_DE_COMPROMISSO,
  ULTIMO_DIA_DA_AGENDA,
  somarDias,
  type Compromisso,
  type Pagina,
  type TipoDeCompromisso,
} from '@central/contratos';

export const VISOES = ['dia', 'semana', 'mes'] as const;
export type Visao = (typeof VISOES)[number];
export const ROTULOS_DAS_VISOES: Readonly<Record<Visao, string>> = { dia: 'Dia', semana: 'Semana', mes: 'Mês' };

export const FILTROS_DE_ESTADO = [...ESTADOS_DO_COMPROMISSO, 'todos'] as const;
export type FiltroDeEstado = (typeof FILTROS_DE_ESTADO)[number];

/** O que a tela da agenda mostra, lido da URL. */
export interface FiltrosDaAgenda {
  visao: Visao;
  /** Dia de referência: o dia mostrado, ou um dia da semana ou do mês mostrados. */
  dia: string;
  estado: FiltroDeEstado;
  tipo: TipoDeCompromisso | null;
  /** Só os compromissos de quem está vendo (`responsavel=eu` na API). */
  meus: boolean;
}

export interface Periodo {
  de: string;
  ate: string;
}

type ParametrosDaUrl = Record<string, string | string[] | undefined>;

const texto = (valor: string | string[] | undefined) => (typeof valor === 'string' ? valor : '');
const umDe = <T extends string>(opcoes: readonly T[], valor: string): T | undefined =>
  opcoes.find((opcao) => opcao === valor);
const meioDia = (dia: string) => new Date(`${dia}T12:00:00Z`);

/**
 * Dia vindo da URL. Fora do formato, inexistente (31/02) ou fora dos anos que a agenda aceita, vale o dia de
 * referência (hoje): é endereço digitado ou adulterado, e a página abre em vez de dar erro.
 */
export function lerDia(valor: string, hoje: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor < PRIMEIRO_DIA_DA_AGENDA || valor > ULTIMO_DIA_DA_AGENDA) {
    return hoje;
  }
  const data = meioDia(valor);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor ? valor : hoje;
}

/** Filtros da tela a partir da URL. Valor desconhecido vira o padrão: semana de hoje, só os agendados. */
export function lerFiltrosDaAgenda(parametros: ParametrosDaUrl, hoje: string): FiltrosDaAgenda {
  return {
    visao: umDe(VISOES, texto(parametros['visao'])) ?? 'semana',
    dia: lerDia(texto(parametros['dia']), hoje),
    estado: umDe(FILTROS_DE_ESTADO, texto(parametros['estado'])) ?? 'agendado',
    tipo: umDe(TIPOS_DE_COMPROMISSO, texto(parametros['tipo'])) ?? null,
    meus: texto(parametros['responsavel']) === 'eu',
  };
}

/** Endereço da agenda com estes filtros. Valores padrão ficam fora da URL; sem `dia`, a agenda abre em hoje. */
export function enderecoDaAgenda(filtros: Omit<FiltrosDaAgenda, 'dia'> & { dia?: string | undefined }): string {
  const consulta = new URLSearchParams();
  if (filtros.visao !== 'semana') consulta.set('visao', filtros.visao);
  if (filtros.dia) consulta.set('dia', filtros.dia);
  if (filtros.estado !== 'agendado') consulta.set('estado', filtros.estado);
  if (filtros.tipo) consulta.set('tipo', filtros.tipo);
  if (filtros.meus) consulta.set('responsavel', 'eu');
  const parametros = consulta.toString();
  return parametros ? `/agenda?${parametros}` : '/agenda';
}

/** Dia da semana, de 0 (domingo) a 6 (sábado). */
export function diaDaSemana(dia: string): number {
  return meioDia(dia).getUTCDay();
}

function ultimoDiaDoMes(dia: string): string {
  const data = meioDia(`${dia.slice(0, 8)}01`);
  // Dia 0 do mês seguinte é o último dia deste.
  data.setUTCMonth(data.getUTCMonth() + 1, 0);
  return data.toISOString().slice(0, 10);
}

/**
 * Período que a visão mostra: o próprio dia; a semana, de domingo a sábado; ou, no mês, a grade inteira, do
 * domingo antes do dia 1 ao sábado depois do último dia (os dias dos meses vizinhos também mostram os seus).
 */
export function periodoDaVisao(visao: Visao, dia: string): Periodo {
  if (visao === 'dia') return { de: dia, ate: dia };
  if (visao === 'semana') {
    const de = somarDias(dia, -diaDaSemana(dia));
    return { de, ate: somarDias(de, 6) };
  }
  const primeiro = `${dia.slice(0, 8)}01`;
  const ultimo = ultimoDiaDoMes(dia);
  return { de: somarDias(primeiro, -diaDaSemana(primeiro)), ate: somarDias(ultimo, 6 - diaDaSemana(ultimo)) };
}

/** Todos os dias do período, em ordem (no máximo 42, as seis semanas da grade do mês). */
export function diasDoPeriodo({ de, ate }: Periodo): string[] {
  const dias: string[] = [];
  for (let dia = de; dia <= ate; dia = somarDias(dia, 1)) dias.push(dia);
  return dias;
}

/** Dia de referência do período anterior (`passos` = -1) ou do próximo (+1), na mesma visão. */
export function deslocar(visao: Visao, dia: string, passos: number): string {
  if (visao === 'dia') return somarDias(dia, passos);
  if (visao === 'semana') return somarDias(dia, 7 * passos);
  // No mês, vai para o dia 1 do mês vizinho: somar um mês a 31/01 daria 03/03.
  const data = meioDia(`${dia.slice(0, 8)}01`);
  data.setUTCMonth(data.getUTCMonth() + passos);
  return data.toISOString().slice(0, 10);
}

/** Até quantas páginas de 100 a visão busca. Mais de 500 compromissos num período não cabem numa tela. */
export const MAXIMO_DE_PAGINAS = 5;

/**
 * Consulta à API dos compromissos do período, uma página de até 100. A grade do mês pode começar antes do
 * primeiro dia aceito pela agenda (ou acabar depois do último): o período vai cortado nesses limites.
 */
export function consultaDoPeriodo(filtros: FiltrosDaAgenda, periodo: Periodo, pagina: number): string {
  const consulta = new URLSearchParams({
    de: periodo.de < PRIMEIRO_DIA_DA_AGENDA ? PRIMEIRO_DIA_DA_AGENDA : periodo.de,
    ate: periodo.ate > ULTIMO_DIA_DA_AGENDA ? ULTIMO_DIA_DA_AGENDA : periodo.ate,
    estado: filtros.estado,
    pagina: String(pagina),
    tamanhoPagina: String(TAMANHO_MAXIMO_DE_PAGINA),
  });
  if (filtros.tipo) consulta.set('tipo', filtros.tipo);
  if (filtros.meus) consulta.set('responsavel', 'eu');
  return `/api/agenda?${consulta.toString()}`;
}

/** Quantas páginas buscar, sabendo o total que a primeira trouxe. */
export function paginasParaBuscar(total: number): number {
  return Math.min(Math.max(1, Math.ceil(total / TAMANHO_MAXIMO_DE_PAGINA)), MAXIMO_DE_PAGINAS);
}

/**
 * Junta as páginas buscadas, em ordem. Um compromisso criado entre uma busca e outra empurra os seguintes uma
 * posição, e o último de uma página reaparece na próxima: fica só a primeira vez. `incompleto` avisa que o
 * período tinha mais do que as páginas buscadas.
 */
export function juntarPaginas(paginas: readonly Pagina<Compromisso>[]): {
  itens: Compromisso[];
  incompleto: boolean;
} {
  const vistos = new Set<string>();
  const itens: Compromisso[] = [];
  for (const item of paginas.flatMap((pagina) => pagina.itens)) {
    if (vistos.has(item.id)) continue;
    vistos.add(item.id);
    itens.push(item);
  }
  const total = paginas[0]?.total ?? 0;
  return { itens, incompleto: total > MAXIMO_DE_PAGINAS * TAMANHO_MAXIMO_DE_PAGINA };
}

/** Compromissos agrupados por dia, mantendo a ordem da API (dia e horário). */
export function porDia<T extends { data: string }>(itens: readonly T[]): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const item of itens) {
    const doDia = grupos.get(item.data);
    if (doDia) doDia.push(item);
    else grupos.set(item.data, [item]);
  }
  return grupos;
}

// Datas em português, sempre em UTC: o dia já é o da unidade e não pode mudar com o fuso do servidor.
const formato = (opcoes: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('pt-BR', { ...opcoes, timeZone: 'UTC' });
const DIA_COMPLETO = formato({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const DIA_DA_SEMANA_E_MES = formato({ weekday: 'long', day: 'numeric', month: 'long' });
const DIA_E_MES = formato({ day: 'numeric', month: 'long' });
const DIA_MES_E_ANO = formato({ day: 'numeric', month: 'long', year: 'numeric' });
const MES_E_ANO = formato({ month: 'long', year: 'numeric' });

const comMaiuscula = (frase: string) => frase.charAt(0).toLocaleUpperCase('pt-BR') + frase.slice(1);

/**
 * Título do período: "Quinta-feira, 10 de dezembro de 2026", "6 a 12 de dezembro de 2026" (a semana pode
 * cruzar o mês ou o ano) ou "Dezembro de 2026".
 */
export function rotuloDoPeriodo(visao: Visao, dia: string): string {
  if (visao === 'dia') return comMaiuscula(DIA_COMPLETO.format(meioDia(dia)));
  if (visao === 'mes') return comMaiuscula(MES_E_ANO.format(meioDia(dia)));
  const { de, ate } = periodoDaVisao('semana', dia);
  const fim = DIA_MES_E_ANO.format(meioDia(ate));
  if (de.slice(0, 4) !== ate.slice(0, 4)) return `${DIA_MES_E_ANO.format(meioDia(de))} a ${fim}`;
  if (de.slice(0, 7) !== ate.slice(0, 7)) return `${DIA_E_MES.format(meioDia(de))} a ${fim}`;
  return `${Number(de.slice(8))} a ${fim}`;
}

/** Título de um dia na semana: "Domingo, 6 de dezembro". */
export function rotuloDoDia(dia: string): string {
  return comMaiuscula(DIA_DA_SEMANA_E_MES.format(meioDia(dia)));
}

/** Dia e mês por extenso ("6 de dezembro"), para leitores de tela na grade do mês. */
export function rotuloCurtoDoDia(dia: string): string {
  return DIA_E_MES.format(meioDia(dia));
}

/** "14:00 às 15:30", "14:00" (sem término) ou "Sem horário". */
export function formatarHorario(compromisso: Pick<Compromisso, 'horaInicio' | 'horaFim'>): string {
  if (!compromisso.horaInicio) return 'Sem horário';
  return compromisso.horaFim ? `${compromisso.horaInicio} às ${compromisso.horaFim}` : compromisso.horaInicio;
}
