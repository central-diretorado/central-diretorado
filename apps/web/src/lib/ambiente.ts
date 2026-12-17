/**
 * Aviso fixo do ambiente de demonstração (docs/guias/demonstracao.md).
 *
 * A web lê `AMBIENTE` em tempo de execução (o layout raiz renderiza por requisição), então a MESMA imagem serve à
 * produção e à demonstração: só a variável muda. Qualquer valor diferente de "demo" (inclusive ausente) não mostra
 * nada.
 */
export const AVISO_DA_DEMONSTRACAO = 'Ambiente de demonstração: use só dados fictícios.';

export function avisoDoAmbiente(ambiente: string | undefined): string | null {
  return ambiente?.trim().toLowerCase() === 'demo' ? AVISO_DA_DEMONSTRACAO : null;
}
