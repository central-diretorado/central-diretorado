/**
 * Rotas de consultoras do serviço de equipe (referência: docs/api/referencia.md#consultoras).
 * Chegam aqui pelo gateway, com o token de contexto já verificado pela GuardaDeContexto.
 * Cada rota declara a permissão exigida; unidade e usuário vêm SEMPRE do contexto autenticado.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  atualizarConsultoraSchema,
  criarConsultoraSchema,
  idSchema,
  listarConsultorasQuerySchema,
  type Alteracao,
  type AtualizarConsultoraValidada,
  type Consultora,
  type CriarConsultoraValidada,
  type Pagina,
  type ResumoConsultoras,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import type { FiltrosDeConsultoras } from './consultoras.repository.js';
import { ConsultorasService } from './consultoras.service.js';

@Controller('consultoras')
export class ConsultorasController {
  constructor(private readonly consultoras: ConsultorasService) {}

  @Get()
  @ExigePermissao({ consultora: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarConsultorasQuerySchema }) filtros: FiltrosDeConsultoras,
  ): Promise<Pagina<Consultora>> {
    return this.consultoras.listar(contexto, filtros);
  }

  @Get('resumo')
  @ExigePermissao({ consultora: ['ler'] })
  resumo(@Contexto() contexto: ContextoDaRequisicao): Promise<ResumoConsultoras> {
    return this.consultoras.resumo(contexto);
  }

  @Get(':id')
  @ExigePermissao({ consultora: ['ler'] })
  buscar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Consultora> {
    return this.consultoras.buscar(contexto, id);
  }

  @Post()
  @ExigePermissao({ consultora: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarConsultoraSchema }) dados: CriarConsultoraValidada,
  ): Promise<Consultora> {
    return this.consultoras.criar(contexto, dados);
  }

  @Patch(':id')
  @ExigePermissao({ consultora: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarConsultoraSchema }) dados: AtualizarConsultoraValidada,
  ): Promise<Consultora> {
    return this.consultoras.atualizar(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ consultora: ['arquivar'] })
  arquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Consultora> {
    return this.consultoras.arquivar(contexto, id);
  }

  @Post(':id/reativar')
  @HttpCode(200)
  @ExigePermissao({ consultora: ['arquivar'] })
  reativar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Consultora> {
    return this.consultoras.reativar(contexto, id);
  }

  @Get(':id/historico')
  @ExigePermissao({ auditoria: ['ler'] })
  historico(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Alteracao[]> {
    return this.consultoras.historico(contexto, id);
  }
}
