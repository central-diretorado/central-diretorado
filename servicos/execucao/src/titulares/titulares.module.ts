import { Module } from '@nestjs/common';
import { TitularesController } from './titulares.controller.js';
import { TitularesRepository } from './titulares.repository.js';

/**
 * Pedidos de titulares (ADR 0032): por enquanto, só a exportação. Lê as tabelas dos outros módulos direto no SQL,
 * sem importar os módulos deles.
 */
@Module({
  controllers: [TitularesController],
  providers: [TitularesRepository],
})
export class TitularesModule {}
