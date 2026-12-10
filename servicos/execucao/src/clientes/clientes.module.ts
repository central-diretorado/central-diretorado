import { Module } from '@nestjs/common';
import { ClientesController } from './clientes.controller.js';
import { ClientesRepository } from './clientes.repository.js';
import { ClientesService } from './clientes.service.js';

/** Clientes (tela 05): a ficha e o consentimento de ofertas. As vendas ficam em VendasModule; o pós-venda vem depois. */
@Module({
  controllers: [ClientesController],
  providers: [ClientesService, ClientesRepository],
})
export class ClientesModule {}
