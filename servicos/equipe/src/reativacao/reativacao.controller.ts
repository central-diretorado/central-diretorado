/**
 * Rotas da reativação (referência: docs/api/referencia.md#reativação).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 * Não existe rota que marque "reativada": quem confirma é a mudança do status oficial (ADR 0025).
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  atualizarAcompanhamentoSchema,
  encerrarAcompanhamentoSchema,
  idSchema,
  iniciarAcompanhamentoSchema,
  listarAcompanhamentosQuerySchema,
  listarBaseDaReativacaoQuerySchema,
  registrarContatoDeReativacaoSchema,
  salvarConfiguracaoDaReativacaoSchema,
  type AcompanhamentoDeReativacao,
  type AtualizarAcompanhamentoValidado,
  type ConfiguracaoDaReativacao,
  type EncerrarAcompanhamentoValidado,
  type IniciarAcompanhamentoValidado,
  type InteracaoDeReativacao,
  type ItemDaBaseDaReativacao,
  type ListarAcompanhamentosQueryValidada,
  type ListarBaseDaReativacaoQueryValidada,
  type Pagina,
  type RegistrarContatoDeReativacaoValidado,
  type ResumoDaReativacao,
  type SalvarConfiguracaoDaReativacaoValidada,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { ReativacaoService } from './reativacao.service.js';

@Controller('reativacao')
export class ReativacaoController {
  constructor(private readonly reativacao: ReativacaoService) {}

  @Get('configuracao')
  @ExigePermissao({ reativacao: ['ler'] })
  configuracao(@Contexto() contexto: ContextoDaRequisicao): Promise<ConfiguracaoDaReativacao> {
    return this.reativacao.configuracao(contexto);
  }

  /** Muda o que conta como base e como reativação: permissão própria ("configurar"). */
  @Put('configuracao')
  @ExigePermissao({ reativacao: ['configurar'] })
  salvarConfiguracao(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: salvarConfiguracaoDaReativacaoSchema }) dados: SalvarConfiguracaoDaReativacaoValidada,
  ): Promise<ConfiguracaoDaReativacao> {
    return this.reativacao.salvarConfiguracao(contexto, dados);
  }

  @Get('resumo')
  @ExigePermissao({ reativacao: ['ler'] })
  resumo(@Contexto() contexto: ContextoDaRequisicao): Promise<ResumoDaReativacao> {
    return this.reativacao.resumo(contexto);
  }

  @Get('base')
  @ExigePermissao({ reativacao: ['ler'] })
  listarBase(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarBaseDaReativacaoQuerySchema }) filtros: ListarBaseDaReativacaoQueryValidada,
  ): Promise<Pagina<ItemDaBaseDaReativacao>> {
    return this.reativacao.listarBase(contexto, filtros);
  }

  @Get('acompanhamentos')
  @ExigePermissao({ reativacao: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarAcompanhamentosQuerySchema }) filtros: ListarAcompanhamentosQueryValidada,
  ): Promise<Pagina<AcompanhamentoDeReativacao>> {
    return this.reativacao.listar(contexto, filtros);
  }

  @Post('acompanhamentos')
  @ExigePermissao({ reativacao: ['editar'] })
  iniciar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: iniciarAcompanhamentoSchema }) dados: IniciarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao> {
    return this.reativacao.iniciar(contexto, dados);
  }

  @Get('acompanhamentos/:id')
  @ExigePermissao({ reativacao: ['ler'] })
  buscar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<AcompanhamentoDeReativacao> {
    return this.reativacao.buscar(contexto, id);
  }

  @Patch('acompanhamentos/:id')
  @ExigePermissao({ reativacao: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarAcompanhamentoSchema }) dados: AtualizarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao> {
    return this.reativacao.atualizar(contexto, id, dados);
  }

  @Get('acompanhamentos/:id/interacoes')
  @ExigePermissao({ reativacao: ['ler'] })
  interacoes(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<InteracaoDeReativacao[]> {
    return this.reativacao.interacoes(contexto, id);
  }

  @Post('acompanhamentos/:id/interacoes')
  @ExigePermissao({ reativacao: ['editar'] })
  registrarContato(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: registrarContatoDeReativacaoSchema }) dados: RegistrarContatoDeReativacaoValidado,
  ): Promise<InteracaoDeReativacao> {
    return this.reativacao.registrarContato(contexto, id, dados);
  }

  /** Fim sem reativação, com motivo. A reativação em si não tem rota: vem do status oficial. */
  @Post('acompanhamentos/:id/encerramento')
  @HttpCode(200)
  @ExigePermissao({ reativacao: ['editar'] })
  encerrar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: encerrarAcompanhamentoSchema }) dados: EncerrarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao> {
    return this.reativacao.encerrar(contexto, id, dados);
  }
}
