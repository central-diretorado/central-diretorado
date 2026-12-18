/**
 * Pedidos de titulares na identidade (ADR 0032; referência: docs/api/referencia.md#titulares). Rotas PROTEGIDAS:
 * além da chave do gateway (guarda global da identidade), exigem o token de contexto, conferido pela
 * GuardaDeContexto com a chave pública da própria identidade. Só a diretora (`titular:*`). A unidade vem do contexto.
 */
import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  type ExportacaoDoServico,
  exportarDadosDoTitularQuerySchema,
  type ExportarDadosDoTitularQueryValidada,
  idSchema,
  type PedidoDeTitular,
  registrarPedidoDeTitularSchema,
  type RegistrarPedidoDeTitularValidado,
  type RegistrarRespostaDoPedido,
  registrarRespostaDoPedidoSchema,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao, GuardaDeContexto } from '@central/nucleo/acesso';
import { TitularesService } from './titulares.service.js';

@Controller('titulares/identidade')
@UseGuards(GuardaDeContexto)
export class TitularesController {
  constructor(private readonly titulares: TitularesService) {}

  @Get('pedidos')
  @ExigePermissao({ titular: ['ler'] })
  @Header('cache-control', 'no-store')
  listarPedidos(@Contexto() contexto: ContextoDaRequisicao): Promise<PedidoDeTitular[]> {
    return this.titulares.listar(contexto);
  }

  /** Registra o pedido. O que elimina apaga a conta (ou o vínculo) na hora e avisa os outros serviços. */
  @Post('pedidos')
  @ExigePermissao({ titular: ['registrar'] })
  @Header('cache-control', 'no-store')
  registrarPedido(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: registrarPedidoDeTitularSchema }) dados: RegistrarPedidoDeTitularValidado,
  ): Promise<PedidoDeTitular> {
    return this.titulares.registrar(contexto, dados);
  }

  /** "Registrar resposta": o dia em que a diretora enviou a resposta à titular. */
  @Post('pedidos/:id/resposta')
  @HttpCode(200)
  @ExigePermissao({ titular: ['registrar'] })
  @Header('cache-control', 'no-store')
  registrarResposta(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: registrarRespostaDoPedidoSchema }) dados: RegistrarRespostaDoPedido,
  ): Promise<PedidoDeTitular> {
    return this.titulares.registrarResposta(contexto, id, dados);
  }

  /** Exportação da conta de acesso e do registro de acesso (ADR 0032). Não fica guardada no servidor. */
  @Get('dados')
  @ExigePermissao({ titular: ['ler'] })
  @Header('cache-control', 'no-store')
  exportar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: exportarDadosDoTitularQuerySchema }) pessoa: ExportarDadosDoTitularQueryValidada,
  ): Promise<ExportacaoDoServico> {
    return this.titulares.exportar(contexto, pessoa);
  }
}
