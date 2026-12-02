/**
 * Valida o destino depois do login (?voltar=...). Só caminhos internos começando com UMA barra.
 * Bloqueia "open redirect": //site.com, /\site.com, https://site.com, javascript:..., etc.
 */
export function destinoSeguro(destino: string | null | undefined): string {
  if (!destino) return '/';
  if (!destino.startsWith('/') || destino.startsWith('//') || destino.startsWith('/\\')) return '/';
  // oxlint-disable-next-line no-control-regex -- de propósito: caracteres de controle no destino são recusados.
  if (/[\u0000-\u001f\\]/.test(destino)) return '/';
  try {
    const url = new URL(destino, 'https://interno.invalid');
    if (url.origin !== 'https://interno.invalid') return '/';
    return `${url.pathname}${url.search}`;
  } catch {
    return '/';
  }
}
