import { Module } from '@nestjs/common';
import { RoteirosModule } from '../roteiros/roteiros.module.js';
import { TarefasController } from './tarefas.controller.js';
import { TarefasRepository } from './tarefas.repository.js';
import { TarefasService } from './tarefas.service.js';

/** Tarefas (tela 07). As etapas do passo a passo também são tarefas: concluir e reabrir mantêm o andamento dele. */
@Module({
  imports: [RoteirosModule],
  controllers: [TarefasController],
  providers: [TarefasService, TarefasRepository],
})
export class TarefasModule {}
