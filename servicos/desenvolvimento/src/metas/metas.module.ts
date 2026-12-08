import { Module } from '@nestjs/common';
import { MetasController } from './metas.controller.js';
import { MetasRepository } from './metas.repository.js';
import { MetasService } from './metas.service.js';

/** Metas (tela 11): metas e realizado do mês, fechamento mensal e marcos de carreira. */
@Module({
  controllers: [MetasController],
  providers: [MetasService, MetasRepository],
})
export class MetasModule {}
