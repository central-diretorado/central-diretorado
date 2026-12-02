/**
 * Configuração do Next.js. Decisões: docs/adr/0010-web-nextjs-mesmo-dominio.md
 */
import path from 'node:path';
import type { NextConfig } from 'next';

const emProducao = process.env.NODE_ENV === 'production';

/** Cabeçalhos fixos em TODAS as respostas (a CSP, que muda a cada requisição, é posta no proxy.ts). */
const cabecalhosDeSeguranca = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
  ...(emProducao ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
];

const configuracao: NextConfig = {
  // Imagem Docker enxuta: só os arquivos necessários (ver apps/web/Dockerfile).
  output: 'standalone',
  // No monorepo, o rastreamento de arquivos precisa enxergar a raiz (pacote @central/contratos).
  outputFileTracingRoot: path.join(import.meta.dirname, '../../'),
  // Não anunciar o framework/versão em X-Powered-By.
  poweredByHeader: false,
  reactStrictMode: true,
  // Sem mapas de código-fonte no navegador em produção (não expõe o código original).
  productionBrowserSourceMaps: false,

  async headers() {
    return [{ source: '/:caminho*', headers: cabecalhosDeSeguranca }];
  },

  /**
   * SÓ EM DESENVOLVIMENTO: o servidor do Next encaminha /api/* para a API local, para o navegador
   * falar com a API pelo mesmo domínio da web (cookies de primeira parte, sem CORS).
   * Em produção quem faz isso é o proxy reverso (infra/caddy/Caddyfile), que também informa o IP
   * real do cliente à API (necessário para o limite de tentativas de login).
   */
  async rewrites() {
    if (emProducao) return [];
    const api = process.env.API_URL_INTERNA ?? 'http://localhost:3333';
    return [{ source: '/api/:caminho*', destination: `${api}/api/:caminho*` }];
  },
};

export default configuracao;
