/**
 * Rotas das clientes (referência: docs/api/referencia.md#clientes).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 * As rotas de "configuracao" ficam antes das de ":id": o caminho fixo é conferido primeiro.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  atualizarClienteSchema,
  criarClienteSchema,
  idSchema,
  listarClientesQuerySchema,
  registrarConsentimentoDeOfertasSchema,
  salvarConfiguracaoDeClientesSchema,
  type AtualizarClienteValidado,
  type Cliente,
  type ConfiguracaoDeClientes,
  type ConsentimentoDeOfertas,
  type CriarClienteValidado,
  type ListarClientesQueryValidada,
  type Pagina,
  type RegistrarConsentimentoDeOfertasValidado,
  type SalvarConfiguracaoDeClientesValidada,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { ClientesService } from './clientes.service.js';

@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  @Get('configuracao')
  @ExigePermissao({ cliente: ['ler'] })
  lerConfiguracao(@Contexto() contexto: ContextoDaRequisicao): Promise<ConfiguracaoDeClientes> {
    return this.clientes.lerConfiguracao(contexto);
  }

  @Put('configuracao')
  @ExigePermissao({ cliente: ['configurar'] })
  salvarConfiguracao(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: salvarConfiguracaoDeClientesSchema }) dados: SalvarConfiguracaoDeClientesValidada,
  ): Promise<ConfiguracaoDeClientes> {
    return this.clientes.salvarConfiguracao(contexto, dados.nomeDaConsultora);
  }

  @Get()
  @ExigePermissao({ cliente: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarClientesQuerySchema }) filtros: ListarClientesQueryValidada,
  ): Promise<Pagina<Cliente>> {
    return this.clientes.listar(contexto, filtros);
  }

  @Post()
  @ExigePermissao({ cliente: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarClienteSchema }) dados: CriarClienteValidado,
  ): Promise<Cliente> {
    return this.clientes.criar(contexto, dados);
  }

  @Get(':id')
  @ExigePermissao({ cliente: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Cliente> {
    return this.clientes.buscar(contexto, id);
  }

  @Patch(':id')
  @ExigePermissao({ cliente: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarClienteSchema }) dados: AtualizarClienteValidado,
  ): Promise<Cliente> {
    return this.clientes.atualizar(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ cliente: ['editar'] })
  arquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Cliente> {
    return this.clientes.definirArquivamento(contexto, id, true);
  }

  @Post(':id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ cliente: ['editar'] })
  desarquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Cliente> {
    return this.clientes.definirArquivamento(contexto, id, false);
  }

  @Get(':id/consentimentos')
  @ExigePermissao({ cliente: ['ler'] })
  consentimentos(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<ConsentimentoDeOfertas[]> {
    return this.clientes.consentimentos(contexto, id);
  }

  @Post(':id/consentimentos')
  @ExigePermissao({ cliente: ['editar'] })
  registrarConsentimento(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: registrarConsentimentoDeOfertasSchema }) dados: RegistrarConsentimentoDeOfertasValidado,
  ): Promise<Cliente> {
    return this.clientes.registrarConsentimento(contexto, id, dados);
  }
}
