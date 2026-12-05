import { Module } from '@nestjs/common';
import { ConfirmacaoDeReativacao } from './confirmacao-de-reativacao.js';
import { EventosDeReativacao } from './eventos-de-reativacao.js';
import { ReativacaoController } from './reativacao.controller.js';
import { ReativacaoRepository } from './reativacao.repository.js';
import { ReativacaoService } from './reativacao.service.js';

/**
 * Reativação (tela 04). NÃO importa o módulo de consultoras: lê a tabela de consultoras direto no SQL. Assim o
 * cadastro de consultoras pode importar este módulo para confirmar a reativação na mesma transação em que grava
 * o status oficial, sem ciclo entre os dois (ADR 0025).
 */
@Module({
  controllers: [ReativacaoController],
  providers: [ReativacaoService, ReativacaoRepository, EventosDeReativacao, ConfirmacaoDeReativacao],
  exports: [ConfirmacaoDeReativacao],
})
export class ReativacaoModule {}
