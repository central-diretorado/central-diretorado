/**
 * Guarda GLOBAL do serviço de identidade: só o GATEWAY pode chamar este serviço.
 *
 * Todo acesso exige o cabeçalho `x-central-chave-gateway` com o segredo compartilhado (CHAVE_DO_GATEWAY),
 * comparado em tempo constante. Exceções marcadas @Publico(): saúde e a chave PÚBLICA (JWKS).
 *
 * Por que, se o serviço já fica numa rede interna: "estar na rede" não é prova de identidade.
 * Um container comprometido na mesma rede não consegue, sem o segredo, trocar sessões por tokens
 * nem forjar o IP do cliente que o limite de tentativas usa. Ver docs/arquitetura/seguranca-entre-servicos.md.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CHAVE_PUBLICO } from '@central/nucleo/acesso';
import type { FastifyRequest } from 'fastify';
import { AMBIENTE, type Ambiente } from '../ambiente.js';

export const CABECALHO_DA_CHAVE_DO_GATEWAY = 'x-central-chave-gateway';

/** Compara segredos em tempo constante (o hash iguala os tamanhos antes da comparação). */
export function segredosIguais(recebido: string, esperado: string): boolean {
  const a = createHash('sha256').update(recebido).digest();
  const b = createHash('sha256').update(esperado).digest();
  return timingSafeEqual(a, b);
}

@Injectable()
export class GuardaDoGateway implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AMBIENTE) private readonly ambiente: Ambiente,
  ) {}

  canActivate(execucao: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, [execucao.getHandler(), execucao.getClass()])) {
      return true;
    }
    const requisicao = execucao.switchToHttp().getRequest<FastifyRequest>();
    const chave = requisicao.headers[CABECALHO_DA_CHAVE_DO_GATEWAY];
    if (typeof chave !== 'string' || !segredosIguais(chave, this.ambiente.CHAVE_DO_GATEWAY)) {
      throw new ForbiddenException({ codigo: 'CHAMADA_NAO_AUTORIZADA', message: 'Acesso negado.' });
    }
    return true;
  }
}
