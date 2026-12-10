/**
 * Rotas das vendas (referência: docs/api/referencia.md#vendas).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 * A rota "resumo" fica antes de ":id": o caminho fixo é conferido primeiro.
 */
import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  cancelarVendaSchema,
  criarVendaSchema,
  idSchema,
  listarVendasQuerySchema,
  registrarRecebimentoSchema,
  resumoDasVendasQuerySchema,
  type CancelarVendaValidada,
  type CriarVendaValidada,
  type ListarVendasQueryValidada,
  type Pagina,
  type RegistrarRecebimentoValidado,
  type ResumoDasVendas,
  type Venda,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { VendasService } from './vendas.service.js';

@Controller('vendas')
export class VendasController {
  constructor(private readonly vendas: VendasService) {}

  @Get('resumo')
  @ExigePermissao({ venda: ['ler'] })
  resumo(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: resumoDasVendasQuerySchema }) filtros: { mes: string },
  ): Promise<ResumoDasVendas> {
    return this.vendas.resumo(contexto, filtros.mes);
  }

  @Get()
  @ExigePermissao({ venda: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarVendasQuerySchema }) filtros: ListarVendasQueryValidada,
  ): Promise<Pagina<Venda>> {
    return this.vendas.listar(contexto, filtros);
  }

  @Post()
  @ExigePermissao({ venda: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarVendaSchema }) dados: CriarVendaValidada,
  ): Promise<Venda> {
    return this.vendas.criar(contexto, dados);
  }

  @Get(':id')
  @ExigePermissao({ venda: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Venda> {
    return this.vendas.buscar(contexto, id);
  }

  @Post(':id/cancelar')
  @HttpCode(200)
  @ExigePermissao({ venda: ['editar'] })
  cancelar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cancelarVendaSchema }) dados: CancelarVendaValidada,
  ): Promise<Venda> {
    return this.vendas.cancelar(contexto, id, dados);
  }

  @Post(':id/recebimentos')
  @ExigePermissao({ venda: ['editar'] })
  registrarRecebimento(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: registrarRecebimentoSchema }) dados: RegistrarRecebimentoValidado,
  ): Promise<Venda> {
    return this.vendas.registrarRecebimento(contexto, id, dados);
  }

  @Post(':id/recebimentos/:recebimentoId/remover')
  @HttpCode(200)
  @ExigePermissao({ venda: ['editar'] })
  removerRecebimento(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('recebimentoId', { schema: idSchema }) recebimentoId: string,
  ): Promise<Venda> {
    return this.vendas.removerRecebimento(contexto, id, recebimentoId);
  }
}
