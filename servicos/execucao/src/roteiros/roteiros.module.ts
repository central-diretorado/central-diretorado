import { Module } from '@nestjs/common';
import { AplicacoesController, RoteirosController } from './roteiros.controller.js';
import { RoteirosRepository } from './roteiros.repository.js';
import { RoteirosService } from './roteiros.service.js';

/**
 * Passo a passo (tela 06): os roteiros da unidade e as aplicações às pessoas. As etapas aplicadas são tarefas: o
 * TarefasModule usa o RoteirosService para manter o andamento quando uma etapa é concluída ou reaberta.
 * O AplicacoesController vem antes: `/roteiros/aplicacoes` não pode cair em `/roteiros/:id`.
 */
@Module({
  controllers: [AplicacoesController, RoteirosController],
  providers: [RoteirosService, RoteirosRepository],
  exports: [RoteirosService],
})
export class RoteirosModule {}
