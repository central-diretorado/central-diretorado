/**
 * TABELA DE ROTAS do gateway: o único lugar que define o que é exposto à internet.
 * Caminho que não está aqui recebe 404 no próprio gateway (nunca chega a um serviço).
 *
 * Modos:
 * - "autenticacao": rotas do Better Auth (login, sessão, unidades, convites). Vão para a identidade COM o
 *   cookie, a origem e a chave do gateway; a resposta pode trazer Set-Cookie.
 * - "publica": não exige sessão (ex.: cadastro por convite). Vai para a identidade com a chave do gateway,
 *   SEM cookie.
 * - "protegida": exige sessão. O gateway troca o cookie por um TOKEN DE CONTEXTO na identidade e envia
 *   só o token ao serviço (o cookie nunca sai do gateway para serviços de domínio).
 *
 * Ao criar um módulo novo: acrescente o prefixo aqui (e um teste em test/gateway.e2e-spec.ts).
 * Serviços futuros já previstos (docs/arquitetura/visao-geral.md):
 *   equipe:          /api/reativacao
 *   execucao:        /api/rotina
 */
export type Destino = 'identidade' | 'equipe' | 'execucao' | 'desenvolvimento';
export type ModoDaRota = 'autenticacao' | 'publica' | 'protegida';

export interface Rota {
  prefixo: string;
  destino: Destino;
  modo: ModoDaRota;
}

export const ROTAS: readonly Rota[] = [
  { prefixo: '/api/auth', destino: 'identidade', modo: 'autenticacao' },
  { prefixo: '/api/convites', destino: 'identidade', modo: 'publica' },
  { prefixo: '/api/consultoras', destino: 'equipe', modo: 'protegida' },
  { prefixo: '/api/potenciais', destino: 'equipe', modo: 'protegida' },
  { prefixo: '/api/reativacao', destino: 'equipe', modo: 'protegida' },
  { prefixo: '/api/tarefas', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/agenda', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/clientes', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/produtos', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/vendas', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/roteiros', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/cursos', destino: 'desenvolvimento', modo: 'protegida' },
  { prefixo: '/api/metas', destino: 'desenvolvimento', modo: 'protegida' },
  { prefixo: '/api/trilhas', destino: 'desenvolvimento', modo: 'protegida' },
  // Pedidos de titulares (ADR 0032): um prefixo por serviço, porque cada um exporta o que é dele.
  { prefixo: '/api/titulares/identidade', destino: 'identidade', modo: 'protegida' },
  { prefixo: '/api/titulares/equipe', destino: 'equipe', modo: 'protegida' },
  { prefixo: '/api/titulares/execucao', destino: 'execucao', modo: 'protegida' },
  { prefixo: '/api/titulares/desenvolvimento', destino: 'desenvolvimento', modo: 'protegida' },
];

/** Casa o prefixo inteiro por segmento: "/api/consultoras" casa "/api/consultoras/1", não "/api/consultorasX". */
export function encontrarRota(caminho: string): Rota | undefined {
  return ROTAS.find((rota) => caminho === rota.prefixo || caminho.startsWith(`${rota.prefixo}/`));
}
