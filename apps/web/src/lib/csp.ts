/**
 * Política de Segurança de Conteúdo (CSP) da web, com nonce novo a cada requisição.
 *
 * O que ela garante: o navegador só executa scripts do próprio domínio que carregam o nonce desta
 * resposta (os do Next recebem automaticamente). Script injetado por XSS não tem o nonce e não roda.
 * Também proíbe enquadrar o site em outro (clickjacking), plugins e envio de formulário para fora.
 *
 * Regra para o time: não usar atributo `style={{...}}` nem <script> inline; use CSS Modules.
 * Detalhes: docs/adr/0010-web-nextjs-mesmo-dominio.md e docs/web/estilo.md.
 */
export function montarCsp(nonce: string, desenvolvimento: boolean): string {
  const diretivas: Record<string, string[]> = {
    'default-src': ["'self'"],
    // 'unsafe-eval' só em desenvolvimento: o React usa eval para mensagens de depuração.
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(desenvolvimento ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", `'nonce-${nonce}'`],
    'img-src': ["'self'", 'blob:', 'data:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
    ...(desenvolvimento ? {} : { 'upgrade-insecure-requests': [] }),
  };
  return Object.entries(diretivas)
    .map(([diretiva, valores]) => [diretiva, ...valores].join(' '))
    .join('; ');
}

export function gerarNonce(): string {
  return btoa(crypto.randomUUID());
}
