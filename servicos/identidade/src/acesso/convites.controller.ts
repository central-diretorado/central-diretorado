import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  cadastroPorConviteSchema,
  idSchema,
  type CadastroPorConvite,
  type ResultadoCadastroPorConvite,
} from '@central/contratos';
import { ConvitesService } from './convites.service.js';

@Controller('convites')
export class ConvitesController {
  constructor(private readonly convites: ConvitesService) {}

  /**
   * Cria a conta de quem recebeu um convite. Não exige sessão (a pessoa ainda não tem conta), mas só
   * chega aqui pelo gateway. Tem limite de tentativas próprio, por IP do cliente, bem mais baixo que o geral.
   */
  @Post(':id/cadastro')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  cadastrar(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cadastroPorConviteSchema }) dados: CadastroPorConvite,
  ): Promise<ResultadoCadastroPorConvite> {
    return this.convites.cadastrar(id, dados);
  }
}
