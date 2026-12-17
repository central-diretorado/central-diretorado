/**
 * Pedidos de titulares na identidade (ADR 0032; referência: docs/api/referencia.md#titulares). Rotas PROTEGIDAS:
 * além da chave do gateway (guarda global da identidade), exigem o token de contexto, conferido pela
 * GuardaDeContexto com a chave pública da própria identidade. Só a diretora (`titular:*`). A unidade vem do contexto.
 */
import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import type { PedidoDeTitular } from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao, GuardaDeContexto } from '@central/nucleo/acesso';
import { TitularesRepository } from './titulares.repository.js';

@Controller('titulares/identidade')
@UseGuards(GuardaDeContexto)
export class TitularesController {
  constructor(private readonly titulares: TitularesRepository) {}

  @Get('pedidos')
  @ExigePermissao({ titular: ['ler'] })
  @Header('cache-control', 'no-store')
  listarPedidos(@Contexto() contexto: ContextoDaRequisicao): Promise<PedidoDeTitular[]> {
    return this.titulares.listarPedidos(contexto);
  }
}
