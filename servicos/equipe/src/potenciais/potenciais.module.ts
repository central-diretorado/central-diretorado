import { Module } from '@nestjs/common';
import { ConsultorasModule } from '../consultoras/consultoras.module.js';
import { EventosDePotencial } from './eventos-de-potencial.js';
import { PotenciaisController } from './potenciais.controller.js';
import { PotenciaisRepository } from './potenciais.repository.js';
import { PotenciaisService } from './potenciais.service.js';

/** Funil de potenciais. Usa o cadastro de consultoras para a conversão (início confirmado). */
@Module({
  imports: [ConsultorasModule],
  controllers: [PotenciaisController],
  providers: [PotenciaisService, PotenciaisRepository, EventosDePotencial],
})
export class PotenciaisModule {}
