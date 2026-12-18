import { Module } from '@nestjs/common';
import { EventosDeTitular } from './eventos-de-titular.js';
import { TitularesController } from './titulares.controller.js';
import { TitularesRepository } from './titulares.repository.js';
import { TitularesService } from './titulares.service.js';

/**
 * Pedidos de titulares (ADR 0032): a lista e o registro, com a eliminação da conta na hora. A exportação da conta, a
 * resposta e o andamento dos outros serviços entram nos próximos passos.
 */
@Module({
  controllers: [TitularesController],
  providers: [TitularesRepository, TitularesService, EventosDeTitular],
})
export class TitularesModule {}
