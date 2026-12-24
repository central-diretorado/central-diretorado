/**
 * A decisão de cada cartão do painel (tela 01), separada da página para ser testada sem navegador.
 *
 * Cada resumo do painel chega em um de três estados, e eles querem dizer coisas diferentes para quem olha:
 * - um valor: o serviço respondeu, e os cartões aparecem;
 * - `null`: o serviço respondeu 5xx (`buscarNaApiSeDisponivel`), e no lugar dos cartões dele vai um aviso, sem
 *   derrubar o resto do painel ([ADR 0021](../../../../docs/adr/0021-referencias-entre-servicos-por-id.md));
 * - `undefined`: a página nem chamou aquele serviço, porque o papel não tem permissão de ler; não aparece nada.
 *
 * São funções, e não um `resumo ?` na tela, por dois motivos: o estado passa a ter nome e teste, e "tem dado" não
 * é a mesma coisa que "é verdadeiro" — um resumo que um dia chegue como `0` ou `''` é dado, e a truthiness o
 * esconderia como se fosse falta de permissão.
 */

/** O serviço respondeu: o cartão mostra os números. Estreita o tipo, para a tela usar o resumo. */
export function temDados<T>(resumo: T | null | undefined): resumo is T {
  return resumo !== null && resumo !== undefined;
}

/** O serviço está fora do ar (5xx): no lugar dos cartões vai o aviso. Sem permissão não é fora do ar. */
export function foraDoAr(resumo: unknown): boolean {
  return resumo === null;
}
