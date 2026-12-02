/**
 * Proxy do Next (antigo "middleware"): roda antes de renderizar cada página.
 *
 * 1. Gera o nonce e a CSP da requisição (o Next aplica o nonce nos próprios scripts).
 * 2. Redireciona para /entrar quem não tem cookie de sessão, em páginas protegidas.
 *    É só uma checagem OTIMISTA (presença do cookie): a validação real da sessão e das permissões
 *    acontece na API a cada chamada. Nunca confie no proxy como única barreira.
 */
import { getSessionCookie } from 'better-auth/cookies';
import { type NextRequest, NextResponse } from 'next/server';
import { gerarNonce, montarCsp } from './lib/csp';

const PAGINAS_PUBLICAS = ['/entrar', '/definir-senha', '/convite/'];

export function proxy(requisicao: NextRequest) {
  const { pathname } = requisicao.nextUrl;
  const publica = PAGINAS_PUBLICAS.some((prefixo) => pathname === prefixo || pathname.startsWith(prefixo));

  if (!publica && !getSessionCookie(requisicao, { cookiePrefix: 'central' })) {
    const destino = new URL('/entrar', requisicao.url);
    if (pathname !== '/') destino.searchParams.set('voltar', pathname);
    return NextResponse.redirect(destino);
  }

  const nonce = gerarNonce();
  const csp = montarCsp(nonce, process.env.NODE_ENV === 'development');
  const cabecalhos = new Headers(requisicao.headers);
  cabecalhos.set('x-nonce', nonce);
  cabecalhos.set('Content-Security-Policy', csp);

  const resposta = NextResponse.next({ request: { headers: cabecalhos } });
  resposta.headers.set('Content-Security-Policy', csp);
  // Páginas com dados pessoais não ficam em cache compartilhado.
  resposta.headers.set('Cache-Control', 'private, no-store');
  return resposta;
}

export const config = {
  matcher: [
    {
      // Tudo, menos a API (encaminhada), arquivos estáticos e ícone.
      source: '/((?!api|_next/static|_next/image|favicon.ico|icone.svg).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
