import { Global, Logger, Module } from '@nestjs/common';
import { type BancoDrizzle, DRIZZLE } from '@central/nucleo/banco';
import { AMBIENTE, type Ambiente } from '../ambiente.js';
import * as esquema from '../banco/esquema.js';
import { AUTH, EMAIL } from './acesso.tokens.js';
import { AuthController } from './auth.controller.js';
import { criarAuth } from './auth.js';
import { ContextoController } from './contexto.controller.js';
import { ConvitesController } from './convites.controller.js';
import { ConvitesService } from './convites.service.js';
import { criarEmail, type Email } from './email.js';
import { GuardaDoGateway } from './guarda-do-gateway.js';

/** Better Auth, convites, emissão do token de contexto e a guarda que só aceita chamadas do gateway. */
@Global()
@Module({
  controllers: [AuthController, ConvitesController, ContextoController],
  providers: [
    {
      provide: EMAIL,
      inject: [AMBIENTE],
      useFactory: (ambiente: Ambiente) => criarEmail(ambiente, new Logger('Email')),
    },
    {
      provide: AUTH,
      inject: [AMBIENTE, DRIZZLE, EMAIL],
      useFactory: (ambiente: Ambiente, db: BancoDrizzle, email: Email) =>
        criarAuth({ ambiente, db, esquema, email, logger: new Logger('BetterAuth') }),
    },
    ConvitesService,
    GuardaDoGateway,
  ],
  exports: [AUTH, EMAIL, GuardaDoGateway],
})
export class AcessoModule {}
