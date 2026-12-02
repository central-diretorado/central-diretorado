import { Module } from '@nestjs/common';
import { TarefasController } from './tarefas.controller.js';
import { TarefasRepository } from './tarefas.repository.js';
import { TarefasService } from './tarefas.service.js';

/** Tarefas (tela 07). */
@Module({
  controllers: [TarefasController],
  providers: [TarefasService, TarefasRepository],
})
export class TarefasModule {}
