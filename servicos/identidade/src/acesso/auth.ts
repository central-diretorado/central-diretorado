/**
 * Configuração do Better Auth (login, sessões, unidades, convites e papéis).
 *
 * O Better Auth roda DENTRO da API (rotas em /api/auth/*). Cada opção abaixo é uma decisão
 * de segurança; o porquê de cada uma está comentado aqui e consolidado em
 * docs/seguranca/autenticacao.md e docs/adr/0007-autenticacao-better-auth.md.
 *
 * Esta fábrica é usada em três lugares, por isso recebe tudo por parâmetro:
 * - a API (AcessoModule);
 * - o script de criação de unidade (src/scripts/criar-unidade.ts);
 * - o CLI do Better Auth, que lê as opções para gerar o schema do banco (auth.cli.ts).
 */
import { expo } from '@better-auth/expo';
import { controleDeAcesso, papeis, papelTemPermissao, PAPEL_CRIADOR } from '@central/contratos/permissoes';
import type { LoggerService } from '@nestjs/common';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { haveIBeenPwned, organization } from 'better-auth/plugins';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { origensConfiaveis, type Ambiente } from '../ambiente.js';
import type { Email } from './email.js';
import { gerarHashDeSenha, verificarSenha } from './senha.js';

/**
 * Cabeçalho interno com o IP do cliente. A API o preenche a partir do IP que o Fastify calculou
 * (respeitando PROXIES_CONFIAVEIS) e APAGA qualquer valor vindo de fora. Assim há uma única fonte
 * de verdade para o IP, usada pelo limite de tentativas. Ver AuthController.
 */
export const CABECALHO_IP_DO_CLIENTE = 'x-central-ip-cliente';

const SEGUNDOS = 1;
const MINUTOS = 60 * SEGUNDOS;
const HORAS = 60 * MINUTOS;
const DIAS = 24 * HORAS;

/** Rotas de leitura da equipe que o Better Auth libera para qualquer membro; restringimos por papel. */
const ROTAS_DE_LEITURA_DA_EQUIPE = new Set([
  '/organization/list-members',
  '/organization/get-full-organization',
  '/organization/list-invitations',
]);

export interface DependenciasDoAuth {
  ambiente: Ambiente;
  db: NodePgDatabase<Record<string, unknown>>;
  /** Tabelas do Better Auth (geradas em acesso.schema.ts). */
  esquema: Record<string, unknown>;
  email: Email;
  logger: LoggerService;
  /** Permite ao script de bootstrap desligar a checagem externa de senhas vazadas. */
  verificarSenhasVazadas?: boolean;
}

export function rotasDesligadas(ambiente: Ambiente): string[] {
  return [
    // Cadastro aberto: desligado. Contas só nascem por convite (ConvitesService) ou pelo script
    // de criação de unidade, que chamam a API interna do Better Auth (não passam por esta lista).
    '/sign-up/email',
    // Criar/excluir unidade não é autoatendimento: só o script de administração cria unidades.
    '/organization/create',
    '/organization/delete',
    // Não temos campos editáveis na sessão; menos superfície exposta.
    '/update-session',
    // Sem provedor de e-mail, pedir redefinição de senha não teria efeito (e confundiria o usuário).
    ...(ambiente.EMAIL_TRANSPORTE === 'desativado' ? ['/request-password-reset'] : []),
  ];
}

export function criarAuth(deps: DependenciasDoAuth) {
  const { ambiente, db, esquema, email, logger } = deps;
  const verificarSenhasVazadas = deps.verificarSenhasVazadas ?? ambiente.VERIFICAR_SENHAS_VAZADAS;

  return betterAuth({
    appName: 'Central do Diretorado',
    baseURL: ambiente.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: ambiente.BETTER_AUTH_SECRET,
    // Requisições de navegador/app com Origin fora desta lista são recusadas (proteção CSRF),
    // e URLs de retorno (callbackURL/redirectTo) fora dela também (proteção contra open redirect).
    trustedOrigins: origensConfiaveis(ambiente),
    database: drizzleAdapter(db, { provider: 'pg', schema: esquema }),
    // Telemetria anônima do Better Auth: desligada explicitamente (LGPD: nada sai sem necessidade).
    telemetry: { enabled: false },
    disabledPaths: rotasDesligadas(ambiente),

    emailAndPassword: {
      enabled: true,
      // Política de senha alinhada ao NIST SP 800-63B e ao OWASP ASVS: comprimento mínimo maior,
      // sem regras de "caractere especial obrigatório", e checagem contra senhas vazadas (plugin HIBP).
      minPasswordLength: 12,
      maxPasswordLength: 128,
      autoSignIn: false,
      // Toda conta é criada já verificada (o link do convite prova a posse do e-mail). Exigir
      // verificação aqui é defesa extra: uma conta não verificada, se surgir, não consegue entrar.
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 1 * HORAS,
      password: {
        hash: gerarHashDeSenha,
        verify: ({ hash, password }) => verificarSenha(hash, password),
      },
      async sendResetPassword({ user, token }) {
        const link = new URL('/definir-senha', ambiente.WEB_URL);
        link.searchParams.set('token', token);
        await email.enviar({
          para: user.email,
          assunto: 'Defina sua senha na Central do Diretorado',
          texto: `Para definir sua senha, abra o link abaixo (válido por 1 hora):\n${link.toString()}\n\nSe você não pediu, ignore esta mensagem.`,
        });
      },
    },

    session: {
      // Sessão de 7 dias, renovada a cada dia de uso: quem usa todo dia não precisa entrar de novo;
      // quem some por 7 dias precisa. A sessão fica no banco, então revogar tem efeito imediato.
      expiresIn: 7 * DIAS,
      updateAge: 1 * DIAS,
      // Sem cache de sessão em cookie: cada requisição confere a sessão no banco (revogação imediata).
      cookieCache: { enabled: false },
    },

    rateLimit: {
      // Ligado em todos os ambientes (o padrão do Better Auth desliga fora de produção).
      enabled: true,
      // No banco, e não em memória: a API é sem estado e pode ter várias instâncias.
      storage: 'database',
      window: 1 * MINUTOS,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 1 * MINUTOS, max: 5 },
        '/request-password-reset': { window: 15 * MINUTOS, max: 3 },
        '/reset-password': { window: 15 * MINUTOS, max: 5 },
        '/change-password': { window: 15 * MINUTOS, max: 5 },
        '/organization/invite-member': { window: 1 * HORAS, max: 30 },
      },
    },

    advanced: {
      cookiePrefix: 'central',
      // Em produção os cookies só trafegam por HTTPS (e ganham o prefixo __Secure-).
      useSecureCookies: ambiente.NODE_ENV === 'production',
      // HttpOnly: JavaScript da página não lê o cookie (mitiga roubo de sessão via XSS).
      // SameSite=Lax: o navegador não envia o cookie em POST vindo de outro site (mitiga CSRF).
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: [CABECALHO_IP_DO_CLIENTE] },
      // IDs aleatórios (UUID v4) em todas as tabelas do Better Auth. O ID do convite vai no link
      // compartilhado, então precisa ser imprevisível.
      database: { generateId: 'uuid' },
    },

    // Erros INESPERADOS (ex.: falha do banco) sobem para o filtro de erros da API em vez de serem
    // impressos pelo Better Auth com console.error, que inclui o SQL e os parâmetros (dados pessoais).
    // O filtro registra só o código SQLSTATE e responde em problem+json. Erros esperados do
    // Better Auth (credencial inválida, sem permissão...) continuam com as respostas normais dele.
    onAPIError: { throw: true },

    logger: {
      level: ambiente.LOG_NIVEL === 'debug' ? 'debug' : 'warn',
      log(nivel, mensagem) {
        // Só a mensagem: os argumentos extras do Better Auth podem conter dados da requisição.
        if (nivel === 'error') logger.error(mensagem, undefined, 'BetterAuth');
        else if (nivel === 'warn') logger.warn(mensagem, 'BetterAuth');
        else logger.debug?.(mensagem, 'BetterAuth');
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!ROTAS_DE_LEITURA_DA_EQUIPE.has(ctx.path)) return;
        // O Better Auth deixa qualquer membro listar membros e convites da unidade. Para a
        // consultora isso exporia nome e e-mail das colegas (LGPD); exigimos a permissão equipe:ler.
        const sessao = await getSessionFromCtx(ctx);
        if (!sessao) return; // a própria rota responde 401
        const consulta = (ctx.query ?? {}) as Record<string, unknown>;
        const unidadeId =
          (typeof consulta['organizationId'] === 'string' ? consulta['organizationId'] : undefined) ??
          sessao.session.activeOrganizationId;
        if (!unidadeId) return; // a própria rota recusa sem unidade
        const membro = await ctx.context.adapter.findOne<{ role: string }>({
          model: 'member',
          where: [
            { field: 'userId', value: sessao.user.id },
            { field: 'organizationId', value: unidadeId },
          ],
        });
        if (!papelTemPermissao(membro?.role, { equipe: ['ler'] })) {
          throw new APIError('FORBIDDEN', { message: 'Seu papel não permite ver a equipe da unidade.' });
        }
      }),
    },

    databaseHooks: {
      session: {
        create: {
          // Quem pertence a uma única unidade já entra com ela selecionada (a maioria dos casos).
          // Quem pertence a várias escolhe no cliente (organization.setActive, que confere o vínculo).
          async before(sessao, contexto) {
            if (!contexto) return;
            const vinculos = await contexto.context.adapter.findMany<{ organizationId: string }>({
              model: 'member',
              where: [{ field: 'userId', value: sessao.userId }],
              limit: 2,
            });
            const unico = vinculos.length === 1 ? vinculos[0] : undefined;
            if (!unico) return;
            return { data: { ...sessao, activeOrganizationId: unico.organizationId } };
          },
        },
      },
    },

    plugins: [
      organization({
        ac: controleDeAcesso,
        roles: papeis,
        creatorRole: PAPEL_CRIADOR,
        // Unidade não é autoatendimento (ver rotasDesligadas). O script de administração cria
        // unidades como "ação de sistema", que o Better Auth permite mesmo com esta opção falsa.
        allowUserToCreateOrganization: false,
        disableOrganizationDeletion: true,
        // Convite vale 3 dias e, ao reenviar, o convite anterior é cancelado (só um link válido).
        invitationExpiresIn: 3 * DIAS,
        cancelPendingInvitationsOnReInvite: true,
        // Aceitar/recusar/ver convite pelo ID exige e-mail verificado, e o e-mail da sessão tem que
        // ser o do convite (regra do Better Auth). Nossas contas já nascem verificadas.
        requireEmailVerificationOnInvitation: true,
        membershipLimit: 500,
        async sendInvitationEmail(dados) {
          const link = new URL(`/convite/${dados.id}`, ambiente.WEB_URL);
          await email.enviar({
            para: dados.email,
            assunto: `Convite para a unidade ${dados.organization.name}`,
            texto: `${dados.inviter.user.name} convidou você para a unidade "${dados.organization.name}" na Central do Diretorado.\nPara aceitar, abra o link (válido por 3 dias):\n${link.toString()}`,
          });
        },
      }),
      // Suporte ao app Expo: aceita a origem do app (esquema centraldiretorado://) e o fluxo de cookies dele.
      expo(),
      // Senhas vazadas: envia só os 5 primeiros caracteres do SHA-1 da senha (k-anonimato).
      // Se o serviço estiver fora do ar, a definição de senha falha (falha fechada) e o usuário tenta de novo.
      haveIBeenPwned({
        enabled: verificarSenhasVazadas,
        customPasswordCompromisedMessage: 'Esta senha aparece em vazamentos públicos de dados. Escolha outra senha.',
      }),
    ],
  });
}

export type Auth = ReturnType<typeof criarAuth>;
