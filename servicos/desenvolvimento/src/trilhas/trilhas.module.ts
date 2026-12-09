import { Module } from '@nestjs/common';
import { PlanosController, TrilhasController } from './trilhas.controller.js';
import { TrilhasRepository } from './trilhas.repository.js';
import { TrilhasService } from './trilhas.service.js';

/** Trilhas individuais (tela 10): trilhas padrão da unidade e planos individuais das consultoras. */
@Module({
  // PlanosController primeiro: "/trilhas/planos" é rota fixa e não pode ser lida como "/trilhas/:id".
  controllers: [PlanosController, TrilhasController],
  providers: [TrilhasService, TrilhasRepository],
})
export class TrilhasModule {}
