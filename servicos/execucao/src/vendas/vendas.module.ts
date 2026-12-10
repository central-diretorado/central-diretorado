import { Module } from '@nestjs/common';
import { ProdutosController } from './produtos.controller.js';
import { ProdutosRepository } from './produtos.repository.js';
import { ProdutosService } from './produtos.service.js';
import { VendasController } from './vendas.controller.js';
import { VendasRepository } from './vendas.repository.js';
import { VendasService } from './vendas.service.js';

/** Vendas (tela 05): catálogo de produtos da unidade, vendas às clientes, recebimentos e indicadores do mês. */
@Module({
  controllers: [ProdutosController, VendasController],
  providers: [ProdutosService, ProdutosRepository, VendasService, VendasRepository],
})
export class VendasModule {}
