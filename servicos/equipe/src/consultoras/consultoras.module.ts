import { Module } from '@nestjs/common';
import { ReativacaoModule } from '../reativacao/reativacao.module.js';
import { ConsultorasController } from './consultoras.controller.js';
import { ConsultorasRepository } from './consultoras.repository.js';
import { ConsultorasService } from './consultoras.service.js';
import { EventosDeConsultora } from './eventos-de-consultora.js';

@Module({
  // Ao gravar o status oficial, o cadastro confirma a reativação na mesma transação (ADR 0025).
  imports: [ReativacaoModule],
  controllers: [ConsultorasController],
  providers: [ConsultorasService, ConsultorasRepository, EventosDeConsultora],
  // O funil de potenciais cria ou vincula consultoras na conversão, na mesma transação.
  exports: [ConsultorasService, ConsultorasRepository, EventosDeConsultora],
})
export class ConsultorasModule {}
