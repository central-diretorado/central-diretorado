/**
 * Mapa ÚNICO de papéis e permissões da Central do Diretorado.
 *
 * Por que fica no pacote de contratos (e não só na API):
 * - a API usa este mapa para AUTORIZAR (guarda de acesso + plugin de organização do Better Auth);
 * - a web e o app usam o MESMO mapa só para decidir o que MOSTRAR (esconder botões sem permissão).
 *   A decisão de segurança é sempre da API; o cliente apenas evita mostrar ações que falhariam.
 *
 * Ter uma única fonte evita a divergência clássica "o botão aparece mas a API recusa" (ou o contrário).
 * Decisão registrada em docs/adr/0008-papeis-e-permissoes.md.
 */
import { type AccessControl, createAccessControl } from 'better-auth/plugins/access';
import { adminAc, defaultStatements, memberAc, ownerAc } from 'better-auth/plugins/organization/access';

/**
 * Recursos e ações. As chaves `organization`, `member`, `invitation`, `team` e `ac` vêm do
 * Better Auth e controlam as rotas de unidade/membros/convites dele. As demais são do nosso domínio.
 *
 * Ao criar um módulo novo (ex.: potenciais), acrescente aqui o recurso e as ações, depois
 * conceda as ações aos papéis abaixo. Rotas sem permissão declarada são negadas pela API.
 */
export const declaracoesDePermissao = {
  ...defaultStatements,
  consultora: ['ler', 'criar', 'editar', 'arquivar'],
  /** Funil de novas consultoras. "converter" confirma o início (cria ou vincula a consultora). */
  potencial: ['ler', 'criar', 'editar', 'converter'],
  /** Central de prioridades (tela 07). Concluir, cancelar e reabrir fazem parte de "editar". */
  tarefa: ['ler', 'criar', 'editar'],
  /** Agenda (tela 08). Cancelar e reativar fazem parte de "editar". */
  compromisso: ['ler', 'criar', 'editar'],
  /**
   * Reativação (tela 04). "editar" abre, conduz e encerra acompanhamentos; "configurar" define quais status
   * oficiais entram na base e quais confirmam a reativação (muda o que conta nos indicadores).
   */
  reativacao: ['ler', 'editar', 'configurar'],
  /**
   * Universidade MK (tela 09). "criar" e "editar" cuidam do catálogo (editar inclui arquivar e desarquivar);
   * "registrar" marca o status de um curso para uma consultora.
   */
  curso: ['ler', 'criar', 'editar', 'registrar'],
  /**
   * Metas (tela 11). "editar" grava as metas e os pontos do mês, fecha e reabre o mês e cuida dos marcos de carreira
   * (criar, editar, arquivar e desarquivar).
   */
  meta: ['ler', 'editar'],
  /**
   * Trilhas individuais (tela 10). "criar" e "editar" cuidam das trilhas padrão e dos planos das consultoras (editar
   * inclui as etapas, arquivar e desarquivar); "registrar" marca o que a consultora assistiu e executou em cada etapa.
   */
  trilha: ['ler', 'criar', 'editar', 'registrar'],
  /**
   * Passo a passo (tela 06): roteiros guiados. "criar" e "editar" cuidam dos roteiros da unidade (editar inclui as
   * etapas, arquivar e desarquivar); "aplicar" aplica um roteiro a uma pessoa e cancela uma aplicação. Aplicar cria
   * tarefas, então também exige `tarefa:criar` (e cancelar, `tarefa:editar`).
   */
  roteiro: ['ler', 'criar', 'editar', 'aplicar'],
  /**
   * Clientes (tela 05). São da unidade: só a diretora e a administradora acessam. "editar" inclui arquivar,
   * desarquivar e registrar o consentimento de ofertas; "configurar" define o nome que entra no texto do consentimento.
   */
  cliente: ['ler', 'criar', 'editar', 'configurar'],
  /**
   * Catálogo de produtos e vendas às clientes (tela 05). Os mesmos papéis das clientes: quem cuida da cliente registra
   * a venda dela. "editar" inclui arquivar produto, cancelar venda e registrar ou remover recebimento. Se um dia a
   * consultora cadastrar clientes, registra também as vendas delas, sempre só das próprias clientes.
   */
  produto: ['ler', 'criar', 'editar'],
  venda: ['ler', 'criar', 'editar'],
  /**
   * Pedidos de titulares (LGPD, art. 18; ADR 0032). Só o papel diretora, que responde pela unidade como controlador:
   * "ler" vê os pedidos e gera a exportação dos dados de uma pessoa; "registrar" registra um pedido (inclusive de
   * eliminação, que não tem volta) e o envio da resposta.
   */
  titular: ['ler', 'registrar'],
  auditoria: ['ler'],
  equipe: ['ler'],
} as const;

// O tipo explícito faz o .d.ts gerado referenciar o tipo do Better Auth (em vez de expandi-lo),
// o que mantém a compatibilidade com organization({ ac }) para quem importa este pacote compilado.
export const controleDeAcesso: AccessControl<typeof declaracoesDePermissao> =
  createAccessControl(declaracoesDePermissao);

/**
 * Papéis de um usuário DENTRO de uma unidade (um usuário pode ter papéis diferentes em unidades diferentes).
 * - diretora: dona da unidade. Tudo o que a administradora faz e, além disso, só ela dá ou tira o papel de
 *   diretora (regra do Better Auth) e só ela cuida dos pedidos de titulares (ADR 0032). A unidade nunca fica sem
 *   diretora, e ninguém exclui a unidade.
 * - administrador: gestão da unidade: cadastros, equipe, convites, dados da unidade (ex.: o nome) e o papel
 *   das pessoas, exceto o de diretora. Confirmado em 02/12/2026 ("definir quem pode editar", do PDF).
 * - consultora: acesso individual limitado. Por enquanto não enxerga dados da equipe nem o funil de
 *   potenciais; as telas "minha trilha / meus cursos" virão com os módulos de desenvolvimento.
 *
 * O que a consultora verá no acesso individual ainda depende do negócio: docs/requisitos/pendencias.md.
 * As regras de unidade e papéis estão testadas em servicos/identidade/test/papeis.e2e-spec.ts.
 */
export const papeis = {
  diretora: controleDeAcesso.newRole({
    ...ownerAc.statements,
    consultora: ['ler', 'criar', 'editar', 'arquivar'],
    potencial: ['ler', 'criar', 'editar', 'converter'],
    tarefa: ['ler', 'criar', 'editar'],
    compromisso: ['ler', 'criar', 'editar'],
    reativacao: ['ler', 'editar', 'configurar'],
    curso: ['ler', 'criar', 'editar', 'registrar'],
    meta: ['ler', 'editar'],
    trilha: ['ler', 'criar', 'editar', 'registrar'],
    roteiro: ['ler', 'criar', 'editar', 'aplicar'],
    cliente: ['ler', 'criar', 'editar', 'configurar'],
    produto: ['ler', 'criar', 'editar'],
    venda: ['ler', 'criar', 'editar'],
    titular: ['ler', 'registrar'],
    auditoria: ['ler'],
    equipe: ['ler'],
  }),
  administrador: controleDeAcesso.newRole({
    ...adminAc.statements,
    consultora: ['ler', 'criar', 'editar', 'arquivar'],
    potencial: ['ler', 'criar', 'editar', 'converter'],
    tarefa: ['ler', 'criar', 'editar'],
    compromisso: ['ler', 'criar', 'editar'],
    reativacao: ['ler', 'editar', 'configurar'],
    curso: ['ler', 'criar', 'editar', 'registrar'],
    meta: ['ler', 'editar'],
    trilha: ['ler', 'criar', 'editar', 'registrar'],
    roteiro: ['ler', 'criar', 'editar', 'aplicar'],
    cliente: ['ler', 'criar', 'editar', 'configurar'],
    produto: ['ler', 'criar', 'editar'],
    venda: ['ler', 'criar', 'editar'],
    auditoria: ['ler'],
    equipe: ['ler'],
  }),
  consultora: controleDeAcesso.newRole({
    ...memberAc.statements,
  }),
};

export type Papel = keyof typeof papeis;

export const PAPEIS: readonly Papel[] = ['diretora', 'administrador', 'consultora'];

/** Papel atribuído automaticamente a quem cria a unidade (o script de criação de unidade). */
export const PAPEL_CRIADOR: Papel = 'diretora';

export const ROTULOS_DOS_PAPEIS: Readonly<Record<Papel, string>> = {
  diretora: 'Diretora',
  administrador: 'Administrador(a)',
  consultora: 'Consultora',
};

type Declaracoes = typeof declaracoesDePermissao;

/** Uma exigência de permissão: recurso -> ações necessárias (todas). Ex.: `{ consultora: ['editar'] }`. */
export type Permissao = {
  readonly [R in keyof Declaracoes]?: ReadonlyArray<Declaracoes[R][number]>;
};

export function ehPapel(valor: string): valor is Papel {
  return Object.hasOwn(papeis, valor);
}

/**
 * Diz se o papel (como gravado pelo Better Auth no membro da unidade) concede a permissão.
 *
 * O Better Auth grava vários papéis separados por vírgula (ex.: "administrador,consultora").
 * Basta UM deles conceder. Papel desconhecido nunca concede nada (falha fechada).
 */
export function papelTemPermissao(papelGravado: string | null | undefined, permissao: Permissao): boolean {
  if (!papelGravado) return false;
  return papelGravado
    .split(',')
    .map((parte) => parte.trim())
    .some((parte) => {
      if (!ehPapel(parte)) return false;
      return papeis[parte].authorize(permissao).success;
    });
}
