/**
 * Rotas do funil de potenciais (referência: docs/api/referencia.md#potenciais).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  atualizarPotencialSchema,
  converterPotencialSchema,
  criarPotencialSchema,
  idSchema,
  listarPotenciaisQuerySchema,
  registrarContatoSchema,
  type AtualizarPotencialValidado,
  type ConversaoDePotencial,
  type ConverterPotencialValidado,
  type CriarPotencialValidado,
  type Interacao,
  type ListarPotenciaisQueryValidada,
  type Pagina,
  type Potencial,
  type RegistrarContatoValidado,
  type ResumoPotenciais,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { PotenciaisService } from './potenciais.service.js';

@Controller('potenciais')
export class PotenciaisController {
  constructor(private readonly potenciais: PotenciaisService) {}

  @Get()
  @ExigePermissao({ potencial: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarPotenciaisQuerySchema }) filtros: ListarPotenciaisQueryValidada,
  ): Promise<Pagina<Potencial>> {
    return this.potenciais.listar(contexto, filtros);
  }

  @Get('resumo')
  @ExigePermissao({ potencial: ['ler'] })
  resumo(@Contexto() contexto: ContextoDaRequisicao): Promise<ResumoPotenciais> {
    return this.potenciais.resumo(contexto);
  }

  @Get(':id')
  @ExigePermissao({ potencial: ['ler'] })
  buscar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Potencial> {
    return this.potenciais.buscar(contexto, id);
  }

  @Post()
  @ExigePermissao({ potencial: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarPotencialSchema }) dados: CriarPotencialValidado,
  ): Promise<Potencial> {
    return this.potenciais.criar(contexto, dados);
  }

  @Patch(':id')
  @ExigePermissao({ potencial: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarPotencialSchema }) dados: AtualizarPotencialValidado,
  ): Promise<Potencial> {
    return this.potenciais.atualizar(contexto, id, dados);
  }

  @Get(':id/interacoes')
  @ExigePermissao({ potencial: ['ler'] })
  interacoes(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Interacao[]> {
    return this.potenciais.interacoes(contexto, id);
  }

  @Post(':id/interacoes')
  @ExigePermissao({ potencial: ['editar'] })
  registrarContato(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: registrarContatoSchema }) dados: RegistrarContatoValidado,
  ): Promise<Interacao> {
    return this.potenciais.registrarContato(contexto, id, dados);
  }

  /** Início confirmado. Cria (ou vincula) uma consultora, por isso exige também `consultora.criar`. */
  @Post(':id/conversao')
  @HttpCode(200)
  @ExigePermissao({ potencial: ['converter'], consultora: ['criar'] })
  converter(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: converterPotencialSchema }) dados: ConverterPotencialValidado,
  ): Promise<ConversaoDePotencial> {
    return this.potenciais.converter(contexto, id, dados);
  }
}
