import { Module } from '@nestjs/common';
import { ConsultorasController } from './consultoras.controller.js';
import { ConsultorasRepository } from './consultoras.repository.js';
import { ConsultorasService } from './consultoras.service.js';
import { EventosDeConsultora } from './eventos-de-consultora.js';

@Module({
  controllers: [ConsultorasController],
  providers: [ConsultorasService, ConsultorasRepository, EventosDeConsultora],
  // O funil de potenciais cria ou vincula consultoras na conversão, na mesma transação.
  exports: [ConsultorasService, ConsultorasRepository, EventosDeConsultora],
})
export class ConsultorasModule {}
