import { type DynamicModule, Global, Module } from '@nestjs/common';
import { GuardaDeContexto, VERIFICADOR_DE_CONTEXTO } from './guarda-de-contexto.js';
import { verificadorPorJwksRemoto, type VerificadorDeContexto } from './token-de-contexto.js';

/**
 * Registra a verificação do token de contexto num serviço de domínio.
 * Produção: `{ urlDoJwks: 'http://identidade:3333/interno/jwks' }`. Testes: `{ verificador }` com chaves locais.
 * O serviço ainda precisa registrar a guarda como APP_GUARD (ver app.module.ts do serviço de equipe).
 */
@Global()
@Module({})
export class AcessoPorContextoModule {
  static registrar(opcoes: { urlDoJwks: string } | { verificador: VerificadorDeContexto }): DynamicModule {
    const verificador = 'verificador' in opcoes ? opcoes.verificador : verificadorPorJwksRemoto(opcoes.urlDoJwks);
    return {
      module: AcessoPorContextoModule,
      providers: [{ provide: VERIFICADOR_DE_CONTEXTO, useValue: verificador }, GuardaDeContexto],
      exports: [VERIFICADOR_DE_CONTEXTO, GuardaDeContexto],
    };
  }
}
