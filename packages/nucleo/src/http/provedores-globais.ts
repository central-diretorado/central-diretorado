/**
 * Provedores globais que todo serviço registra no módulo raiz, na ORDEM certa:
 *   1. ThrottlerGuard  — limita requisições ANTES de qualquer consulta;
 *   2. guarda de acesso do serviço (token de contexto, chave do gateway...), quando houver;
 *   3. filtro de erros (Problem Details) e validação (Standard Schema / Zod).
 */
import { type Provider, StandardSchemaValidationPipe, type Type } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { FiltroDeErros } from '../erros/filtro-de-erros.js';
import { erroDeValidacao } from '../erros/validacao.js';

export function provedoresGlobaisDoServico(guardaDeAcesso?: Type<unknown>): Provider[] {
  return [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    ...(guardaDeAcesso ? [{ provide: APP_GUARD, useExisting: guardaDeAcesso }] : []),
    { provide: APP_FILTER, useClass: FiltroDeErros },
    { provide: APP_PIPE, useFactory: () => new StandardSchemaValidationPipe({ exceptionFactory: erroDeValidacao }) },
  ];
}
