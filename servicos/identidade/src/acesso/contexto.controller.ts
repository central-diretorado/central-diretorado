/**
 * Rotas INTERNAS (fora de /api; o gateway nunca as expõe):
 *
 * POST /interno/contexto — troca a sessão (cookie repassado pelo gateway) por um TOKEN DE CONTEXTO.
 *   Confere, nesta ordem, e nega na primeira falha:
 *     1. sessão válida (no banco, via Better Auth)                     -> senão 401 NAO_AUTENTICADO
 *     2. unidade ativa na sessão                                       -> senão 403 UNIDADE_NAO_SELECIONADA
 *     3. o usuário é membro da unidade AGORA (relido a cada pedido:     -> senão 403 SEM_ACESSO_A_UNIDADE
 *        quem foi removido perde o acesso na hora, mesmo com sessão aberta)
 *   e devolve um token assinado, válido por 60 s, com usuário, unidade, papel e nome.
 *
 * GET /interno/jwks — chave PÚBLICA para os serviços verificarem os tokens (sem a parte privada).
 */
import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import {
  chavePublicaDe,
  emitirTokenDeContexto,
  Publico,
  VALIDADE_DO_CONTEXTO_EM_SEGUNDOS,
} from '@central/nucleo/acesso';
import { type BancoDrizzle, DRIZZLE } from '@central/nucleo/banco';
import { fromNodeHeaders } from 'better-auth/node';
import { and, eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { JWK } from 'jose';
import { AMBIENTE, type Ambiente } from '../ambiente.js';
import { member } from './acesso.schema.js';
import { AUTH } from './acesso.tokens.js';
import type { Auth } from './auth.js';

export interface RespostaDoContexto {
  token: string;
  expiraEm: string;
}

@Controller('interno')
@SkipThrottle()
export class ContextoController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(DRIZZLE) private readonly db: BancoDrizzle,
    @Inject(AMBIENTE) private readonly ambiente: Ambiente,
  ) {}

  @Post('contexto')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  async contexto(@Req() requisicao: FastifyRequest): Promise<RespostaDoContexto> {
    // Só o cookie interessa aqui; nenhum outro cabeçalho do cliente influencia a decisão.
    const cabecalhos = new Headers();
    if (requisicao.headers.cookie) cabecalhos.set('cookie', requisicao.headers.cookie);
    const sessao = await this.auth.api.getSession({ headers: fromNodeHeaders(Object.fromEntries(cabecalhos)) });
    if (!sessao) {
      throw new UnauthorizedException({ codigo: 'NAO_AUTENTICADO', message: 'Entre na sua conta para continuar.' });
    }

    const unidadeId = sessao.session.activeOrganizationId;
    if (!unidadeId) {
      throw new ForbiddenException({
        codigo: 'UNIDADE_NAO_SELECIONADA',
        message: 'Selecione uma unidade para continuar.',
      });
    }

    const [vinculo] = await this.db
      .select({ papel: member.role })
      .from(member)
      .where(and(eq(member.userId, sessao.user.id), eq(member.organizationId, unidadeId)))
      .limit(1);
    if (!vinculo) {
      throw new ForbiddenException({ codigo: 'SEM_ACESSO_A_UNIDADE', message: 'Você não faz parte desta unidade.' });
    }

    const token = await emitirTokenDeContexto(this.ambiente.CONTEXTO_CHAVE_PRIVADA, {
      usuarioId: sessao.user.id,
      unidadeId,
      papel: vinculo.papel,
      nome: sessao.user.name,
      sessaoId: sessao.session.id,
    });
    return { token, expiraEm: new Date(Date.now() + VALIDADE_DO_CONTEXTO_EM_SEGUNDOS * 1000).toISOString() };
  }

  @Get('jwks')
  @Publico()
  @Header('cache-control', 'public, max-age=300')
  jwks(): { keys: JWK[] } {
    return { keys: [chavePublicaDe(this.ambiente.CONTEXTO_CHAVE_PRIVADA)] };
  }
}
