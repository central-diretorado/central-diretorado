/**
 * Contexto de quem está fazendo a requisição, montado pela GuardaDeContexto DEPOIS de verificar o
 * token de contexto e a permissão. Controladores recebem com `@Contexto()`.
 *
 * Nunca aceite unidade, usuário ou papel vindos do corpo/URL da requisição: use sempre este contexto.
 */
import { createParamDecorator, type ExecutionContext, InternalServerErrorException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { ContextoAutenticado } from './token-de-contexto.js';

export type ContextoDaRequisicao = ContextoAutenticado;

declare module 'fastify' {
  interface FastifyRequest {
    contexto?: ContextoDaRequisicao;
  }
}

export const Contexto = createParamDecorator((_dado: unknown, execucao: ExecutionContext) => {
  const requisicao = execucao.switchToHttp().getRequest<FastifyRequest>();
  if (!requisicao.contexto) {
    // Só acontece se uma rota pública tentar ler o contexto: erro de programação, não do usuário.
    throw new InternalServerErrorException('Contexto de acesso ausente nesta rota.');
  }
  return requisicao.contexto;
});
