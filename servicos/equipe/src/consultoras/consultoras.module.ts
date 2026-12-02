import { Module } from '@nestjs/common';
import { ConsultorasController } from './consultoras.controller.js';
import { ConsultorasRepository } from './consultoras.repository.js';
import { ConsultorasService } from './consultoras.service.js';
import { EventosDeConsultora } from './eventos-de-consultora.js';

@Module({
  controllers: [ConsultorasController],
  providers: [ConsultorasService, ConsultorasRepository, EventosDeConsultora],
  exports: [ConsultorasService],
})
export class ConsultorasModule {}
