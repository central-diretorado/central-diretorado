/**
 * Rotas do Passo a passo (referência: docs/api/referencia.md#passo-a-passo).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 *
 * Remover uma etapa é `POST .../remover`, como nas trilhas: nada é apagado do banco (a etapa sai da lista, e o
 * histórico de auditoria guarda a lista anterior). Marcar e desmarcar uma etapa aplicada são as rotas de conclusão e
 * de reabertura da tarefa (`/api/tarefas/:id/conclusao` e `/reabertura`).
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  aplicarRoteiroSchema,
  atualizarRoteiroSchema,
  cancelarAplicacaoSchema,
  criarRoteiroSchema,
  etapaDoRoteiroSchema,
  idSchema,
  listarAplicacoesQuerySchema,
  listarRoteirosQuerySchema,
  moverEtapaDoRoteiroSchema,
  type AplicacaoDeRoteiro,
  type AplicarRoteiroValidado,
  type AtualizarRoteiroValidado,
  type CancelarAplicacaoValidado,
  type CriarRoteiroValidado,
  type EtapaDoRoteiroValidada,
  type ListarAplicacoesQueryValidada,
  type ListarRoteirosQueryValidada,
  type MoverEtapaDoRoteiroValidado,
  type ResumoDaAplicacao,
  type Roteiro,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { RoteirosService } from './roteiros.service.js';

/** Roteiros aplicados às pessoas (`/roteiros/aplicacoes`). */
@Controller('roteiros/aplicacoes')
export class AplicacoesController {
  constructor(private readonly roteiros: RoteirosService) {}

  /** Filtra por estado, roteiro ou pessoa; no máximo MAXIMO_DE_APLICACOES_NA_LISTA, as mais recentes primeiro. */
  @Get()
  @ExigePermissao({ roteiro: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarAplicacoesQuerySchema }) filtros: ListarAplicacoesQueryValidada,
  ): Promise<ResumoDaAplicacao[]> {
    return this.roteiros.listarAplicacoes(contexto, filtros);
  }

  /** O checklist: as tarefas da aplicação, na ordem das etapas. */
  @Get(':id')
  @ExigePermissao({ roteiro: ['ler'], tarefa: ['ler'] })
  buscar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<AplicacaoDeRoteiro> {
    return this.roteiros.buscarAplicacao(contexto, id);
  }

  /** Cancela o passo a passo e as etapas em aberto dele, por isso exige também `tarefa:editar`. */
  @Post(':id/cancelar')
  @HttpCode(200)
  @ExigePermissao({ roteiro: ['aplicar'], tarefa: ['editar'] })
  cancelar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: cancelarAplicacaoSchema }) dados: CancelarAplicacaoValidado,
  ): Promise<AplicacaoDeRoteiro> {
    return this.roteiros.cancelar(contexto, id, dados.motivo);
  }
}

/** Roteiros da unidade (`/roteiros`). */
@Controller('roteiros')
export class RoteirosController {
  constructor(private readonly roteiros: RoteirosService) {}

  @Get()
  @ExigePermissao({ roteiro: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarRoteirosQuerySchema }) filtros: ListarRoteirosQueryValidada,
  ): Promise<Roteiro[]> {
    return this.roteiros.listarRoteiros(contexto, filtros);
  }

  @Post()
  @ExigePermissao({ roteiro: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarRoteiroSchema }) dados: CriarRoteiroValidado,
  ): Promise<Roteiro> {
    return this.roteiros.criarRoteiro(contexto, dados);
  }

  @Get(':id')
  @ExigePermissao({ roteiro: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Roteiro> {
    return this.roteiros.buscarRoteiro(contexto, id);
  }

  @Patch(':id')
  @ExigePermissao({ roteiro: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarRoteiroSchema }) dados: AtualizarRoteiroValidado,
  ): Promise<Roteiro> {
    return this.roteiros.atualizarRoteiro(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ roteiro: ['editar'] })
  arquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Roteiro> {
    return this.roteiros.arquivarRoteiro(contexto, id);
  }

  @Post(':id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ roteiro: ['editar'] })
  desarquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Roteiro> {
    return this.roteiros.desarquivarRoteiro(contexto, id);
  }

  @Post(':id/etapas')
  @HttpCode(200)
  @ExigePermissao({ roteiro: ['editar'] })
  incluirEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: etapaDoRoteiroSchema }) dados: EtapaDoRoteiroValidada,
  ): Promise<Roteiro> {
    return this.roteiros.incluirEtapa(contexto, id, dados);
  }

  @Put(':id/etapas/:etapaId')
  @ExigePermissao({ roteiro: ['editar'] })
  alterarEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: etapaDoRoteiroSchema }) dados: EtapaDoRoteiroValidada,
  ): Promise<Roteiro> {
    return this.roteiros.alterarEtapa(contexto, id, etapaId, dados);
  }

  @Post(':id/etapas/:etapaId/mover')
  @HttpCode(200)
  @ExigePermissao({ roteiro: ['editar'] })
  moverEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: moverEtapaDoRoteiroSchema }) dados: MoverEtapaDoRoteiroValidado,
  ): Promise<Roteiro> {
    return this.roteiros.moverEtapa(contexto, id, etapaId, dados.posicao);
  }

  @Post(':id/etapas/:etapaId/remover')
  @HttpCode(200)
  @ExigePermissao({ roteiro: ['editar'] })
  removerEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
  ): Promise<Roteiro> {
    return this.roteiros.removerEtapa(contexto, id, etapaId);
  }

  /** Aplica o roteiro a uma pessoa. Cria uma tarefa por etapa, por isso exige também `tarefa:criar`. */
  @Post(':id/aplicacoes')
  @ExigePermissao({ roteiro: ['aplicar'], tarefa: ['criar'] })
  aplicar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: aplicarRoteiroSchema }) dados: AplicarRoteiroValidado,
  ): Promise<AplicacaoDeRoteiro> {
    return this.roteiros.aplicar(contexto, id, dados);
  }
}
