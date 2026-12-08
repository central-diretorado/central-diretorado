/**
 * Rotas das Metas (referência: docs/api/referencia.md#metas).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  atualizarMarcoSchema,
  criarMarcoSchema,
  fecharMesSchema,
  gravarMesDeMetasSchema,
  idSchema,
  listarMarcosQuerySchema,
  listarMesesDeMetasQuerySchema,
  mesSchema,
  type AtualizarMarcoValidado,
  type CriarMarcoValidado,
  type FecharMesValidado,
  type GravarMesDeMetasValidado,
  type ListarMarcosQueryValidada,
  type ListarMesesDeMetasQueryValidada,
  type Marco,
  type MesDeMetas,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { MetasService } from './metas.service.js';

@Controller('metas')
export class MetasController {
  constructor(private readonly metas: MetasService) {}

  /** Histórico mensal: os meses com algo gravado no intervalo (sem intervalo, os 12 meses até o atual). */
  @Get()
  @ExigePermissao({ meta: ['ler'] })
  historico(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarMesesDeMetasQuerySchema }) filtros: ListarMesesDeMetasQueryValidada,
  ): Promise<MesDeMetas[]> {
    return this.metas.historico(contexto, filtros);
  }

  /** A lista inteira cabe numa resposta: a unidade tem no máximo MAXIMO_DE_MARCOS_POR_UNIDADE marcos. */
  @Get('marcos')
  @ExigePermissao({ meta: ['ler'] })
  listarMarcos(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarMarcosQuerySchema }) filtros: ListarMarcosQueryValidada,
  ): Promise<Marco[]> {
    return this.metas.listarMarcos(contexto, filtros);
  }

  @Post('marcos')
  @ExigePermissao({ meta: ['editar'] })
  criarMarco(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarMarcoSchema }) dados: CriarMarcoValidado,
  ): Promise<Marco> {
    return this.metas.criarMarco(contexto, dados);
  }

  @Get('marcos/:id')
  @ExigePermissao({ meta: ['ler'] })
  buscarMarco(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Marco> {
    return this.metas.buscarMarco(contexto, id);
  }

  @Patch('marcos/:id')
  @ExigePermissao({ meta: ['editar'] })
  atualizarMarco(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarMarcoSchema }) dados: AtualizarMarcoValidado,
  ): Promise<Marco> {
    return this.metas.atualizarMarco(contexto, id, dados);
  }

  @Post('marcos/:id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ meta: ['editar'] })
  arquivarMarco(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Marco> {
    return this.metas.arquivarMarco(contexto, id);
  }

  @Post('marcos/:id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ meta: ['editar'] })
  desarquivarMarco(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Marco> {
    return this.metas.desarquivarMarco(contexto, id);
  }

  /** O mês (AAAA-MM). Sem nada gravado, volta vazio. */
  @Get(':mes')
  @ExigePermissao({ meta: ['ler'] })
  buscarMes(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('mes', { schema: mesSchema }) mes: string,
  ): Promise<MesDeMetas> {
    return this.metas.buscarMes(contexto, mes);
  }

  /** Grava as metas e os pontos do mês: cria ou substitui (o histórico guarda o anterior). */
  @Put(':mes')
  @ExigePermissao({ meta: ['editar'] })
  gravarMes(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('mes', { schema: mesSchema }) mes: string,
    @Body({ schema: gravarMesDeMetasSchema }) dados: GravarMesDeMetasValidado,
  ): Promise<MesDeMetas> {
    return this.metas.gravarMes(contexto, mes, dados);
  }

  @Post(':mes/fechamento')
  @HttpCode(200)
  @ExigePermissao({ meta: ['editar'] })
  fecharMes(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('mes', { schema: mesSchema }) mes: string,
    @Body({ schema: fecharMesSchema }) dados: FecharMesValidado,
  ): Promise<MesDeMetas> {
    return this.metas.fecharMes(contexto, mes, dados);
  }

  @Post(':mes/reabertura')
  @HttpCode(200)
  @ExigePermissao({ meta: ['editar'] })
  reabrirMes(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('mes', { schema: mesSchema }) mes: string,
  ): Promise<MesDeMetas> {
    return this.metas.reabrirMes(contexto, mes);
  }
}
