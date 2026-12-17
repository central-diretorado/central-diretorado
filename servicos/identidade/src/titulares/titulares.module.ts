import { Module } from '@nestjs/common';
import { TitularesController } from './titulares.controller.js';
import { TitularesRepository } from './titulares.repository.js';

/**
 * Pedidos de titulares (ADR 0032): por enquanto, a lista. O registro, a eliminação, a exportação da conta e a resposta
 * entram no próximo passo.
 */
@Module({
  controllers: [TitularesController],
  providers: [TitularesRepository],
})
export class TitularesModule {}
