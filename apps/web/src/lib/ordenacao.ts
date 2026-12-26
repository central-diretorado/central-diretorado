/**
 * Ordenação das listas pelo cabeçalho: a tela lê `ordenarPor` e `sentido` da URL, repassa à API e monta o link de
 * cada coluna. As colunas são as do contrato da lista (`COLUNAS_ORDENAVEIS_*`), e quem ordena é o servidor, então a
 * ordem vale para a base inteira, não só para a página aberta.
 */
import { SENTIDOS_DE_ORDENACAO, type SentidoDeOrdenacao } from '@central/contratos';

export interface Ordenacao<Coluna extends string = string> {
  ordenarPor?: Coluna;
  sentido: SentidoDeOrdenacao;
}

/** O valor é um dos da lista (a coluna da tela, o sentido)? Parâmetro repetido na URL vem como lista e não é. */
function estaNaLista<const Valores extends readonly string[]>(
  valores: Valores,
  valor: unknown,
): valor is Valores[number] {
  const lista: readonly string[] = valores;
  return typeof valor === 'string' && lista.includes(valor);
}

/**
 * Lê a ordenação da URL, com as mesmas listas fechadas da API. URL adulterada (coluna que a lista não ordena, sentido
 * estranho, parâmetro repetido) deixa a lista na ordem de sempre, em vez de virar uma página de erro.
 */
export function lerOrdenacao<const Colunas extends readonly [string, ...string[]]>(
  parametros: Record<string, string | string[] | undefined>,
  colunas: Colunas,
): Ordenacao<Colunas[number]> {
  const ordenarPor = parametros['ordenarPor'];
  const sentido = parametros['sentido'] ?? 'crescente';
  if (!estaNaLista(colunas, ordenarPor) || !estaNaLista(SENTIDOS_DE_ORDENACAO, sentido))
    return { sentido: 'crescente' };
  return { ordenarPor, sentido };
}

/** Põe a ordenação na consulta à API. Sem coluna, a consulta fica como antes (a ordem de sempre da lista). */
export function aplicarOrdenacao(consulta: URLSearchParams, ordenacao: Ordenacao): void {
  if (ordenacao.ordenarPor === undefined) return;
  consulta.set('ordenarPor', ordenacao.ordenarPor);
  consulta.set('sentido', ordenacao.sentido);
}

/**
 * Link do cabeçalho de uma coluna: coluna nova começa crescente; a coluna ativa inverte o sentido. Volta à página 1,
 * porque a página 3 de outra ordem não quer dizer nada, e mantém os filtros.
 */
export function linkDeOrdenacao(caminho: string, consulta: URLSearchParams, coluna: string, atual: Ordenacao): string {
  const proxima = new URLSearchParams(consulta);
  proxima.delete('pagina');
  proxima.delete('tamanhoPagina');
  const sentido = atual.ordenarPor === coluna && atual.sentido === 'crescente' ? 'decrescente' : 'crescente';
  proxima.set('ordenarPor', coluna);
  proxima.set('sentido', sentido);
  return `${caminho}?${proxima.toString()}`;
}

/** `aria-sort` do cabeçalho: só a coluna ordenada tem, para o leitor de tela anunciar a ordem. */
export function ariaSortDa(coluna: string, atual: Ordenacao): 'ascending' | 'descending' | undefined {
  if (atual.ordenarPor !== coluna) return undefined;
  return atual.sentido === 'crescente' ? 'ascending' : 'descending';
}
