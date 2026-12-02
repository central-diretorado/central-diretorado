/**
 * Guarda GLOBAL dos serviços de domínio (equipe, execução, desenvolvimento). Nega na primeira falha:
 *
 *   1. Rota @Publico()? libera.
 *   2. Rota sem @ExigePermissao? NEGA (403) e loga erro: esquecer a anotação nunca abre acesso.
 *   3. Token de contexto (Authorization: Bearer) válido? Assinado pela identidade, dentro da validade,
 *      emissor/público/tipo corretos. Senão 401.
 *   4. O papel do token concede a permissão exigida? Senão 403 SEM_PERMISSAO.
 *
 * O serviço NÃO confia em estar "dentro da rede": sem token válido, nada é atendido.
 */
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { papelTemPermissao, type Permissao } from '@central/contratos';
import type { FastifyRequest } from 'fastify';
import { CHAVE_PERMISSAO, CHAVE_PUBLICO } from './decoradores.js';
import type { VerificadorDeContexto } from './token-de-contexto.js';

export const VERIFICADOR_DE_CONTEXTO = Symbol('VERIFICADOR_DE_CONTEXTO');

@Injectable()
export class GuardaDeContexto implements CanActivate {
  private readonly logger = new Logger('GuardaDeContexto');

  constructor(
    private readonly reflector: Reflector,
    @Inject(VERIFICADOR_DE_CONTEXTO) private readonly verificar: VerificadorDeContexto,
  ) {}

  async canActivate(execucao: ExecutionContext): Promise<boolean> {
    const alvos = [execucao.getHandler(), execucao.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, alvos)) return true;

    const requisicao = execucao.switchToHttp().getRequest<FastifyRequest>();
    const permissao = this.reflector.getAllAndOverride<Permissao | undefined>(CHAVE_PERMISSAO, alvos);
    if (!permissao) {
      this.logger.error('Rota sem @Publico nem @ExigePermissao foi negada', {
        rota: requisicao.routeOptions?.url,
        metodo: requisicao.method,
      });
      throw new ForbiddenException({ codigo: 'ROTA_SEM_PERMISSAO_DECLARADA', message: 'Acesso negado.' });
    }

    const autorizacao = requisicao.headers.authorization;
    const token = autorizacao?.startsWith('Bearer ') ? autorizacao.slice('Bearer '.length).trim() : undefined;
    if (!token) {
      throw new UnauthorizedException({ codigo: 'NAO_AUTENTICADO', message: 'Entre na sua conta para continuar.' });
    }

    let contexto;
    try {
      contexto = await this.verificar(token);
    } catch {
      throw new UnauthorizedException({ codigo: 'NAO_AUTENTICADO', message: 'Entre na sua conta para continuar.' });
    }

    if (!papelTemPermissao(contexto.papel, permissao)) {
      throw new ForbiddenException({
        codigo: 'SEM_PERMISSAO',
        message: 'Seu papel nesta unidade não permite esta ação.',
      });
    }

    requisicao.contexto = contexto;
    return true;
  }
}
