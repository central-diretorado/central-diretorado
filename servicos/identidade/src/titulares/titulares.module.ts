import { Module } from '@nestjs/common';
import { EventosDeTitular } from './eventos-de-titular.js';
import { TitularesController } from './titulares.controller.js';
import { TitularesRepository } from './titulares.repository.js';
import { TitularesService } from './titulares.service.js';

/**
 * Pedidos de titulares (ADR 0032): a lista, o registro (com a eliminação da conta na hora), a exportação da conta, a
 * resposta e o andamento dos outros serviços. O `TitularesService` sai do módulo para o consumidor de
 * `titular.eliminacao_concluida` (MensageriaModule).
 */
@Module({
  controllers: [TitularesController],
  providers: [TitularesRepository, TitularesService, EventosDeTitular],
  exports: [TitularesService],
})
export class TitularesModule {}
