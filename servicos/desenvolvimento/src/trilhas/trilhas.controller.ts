/**
 * Rotas das Trilhas individuais (referência: docs/api/referencia.md#trilhas-individuais).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 *
 * Remover uma etapa é `POST .../remover`, como arquivar: nada é apagado do banco (a etapa sai da lista, e o histórico
 * de auditoria guarda a lista anterior).
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  atualizarPlanoSchema,
  atualizarTrilhaSchema,
  criarPlanoSchema,
  criarTrilhaSchema,
  etapaSchema,
  idSchema,
  listarPlanosQuerySchema,
  listarTrilhasQuerySchema,
  moverEtapaSchema,
  registrarEtapaDoPlanoSchema,
  type AtualizarPlanoValidado,
  type AtualizarTrilhaValidada,
  type CriarPlanoValidado,
  type CriarTrilhaValidada,
  type EtapaValidada,
  type ListarPlanosQueryValidada,
  type ListarTrilhasQueryValidada,
  type MoverEtapaValidado,
  type PlanoIndividual,
  type RegistrarEtapaDoPlanoValidado,
  type Trilha,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { TrilhasService } from './trilhas.service.js';

/** Planos individuais das consultoras (`/trilhas/planos`). */
@Controller('trilhas/planos')
export class PlanosController {
  constructor(private readonly trilhas: TrilhasService) {}

  /** Filtra por consultora ou trilha; no máximo MAXIMO_DE_PLANOS_NA_LISTA, os mais recentes primeiro. */
  @Get()
  @ExigePermissao({ trilha: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarPlanosQuerySchema }) filtros: ListarPlanosQueryValidada,
  ): Promise<PlanoIndividual[]> {
    return this.trilhas.listarPlanos(contexto, filtros);
  }

  @Post()
  @ExigePermissao({ trilha: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarPlanoSchema }) dados: CriarPlanoValidado,
  ): Promise<PlanoIndividual> {
    return this.trilhas.criarPlano(contexto, dados);
  }

  @Get(':id')
  @ExigePermissao({ trilha: ['ler'] })
  buscar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<PlanoIndividual> {
    return this.trilhas.buscarPlano(contexto, id);
  }

  @Patch(':id')
  @ExigePermissao({ trilha: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarPlanoSchema }) dados: AtualizarPlanoValidado,
  ): Promise<PlanoIndividual> {
    return this.trilhas.atualizarPlano(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  arquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<PlanoIndividual> {
    return this.trilhas.arquivarPlano(contexto, id);
  }

  @Post(':id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  desarquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<PlanoIndividual> {
    return this.trilhas.desarquivarPlano(contexto, id);
  }

  @Post(':id/etapas')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  incluirEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: etapaSchema }) dados: EtapaValidada,
  ): Promise<PlanoIndividual> {
    return this.trilhas.incluirEtapaNoPlano(contexto, id, dados);
  }

  @Put(':id/etapas/:etapaId')
  @ExigePermissao({ trilha: ['editar'] })
  alterarEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: etapaSchema }) dados: EtapaValidada,
  ): Promise<PlanoIndividual> {
    return this.trilhas.alterarEtapaDoPlano(contexto, id, etapaId, dados);
  }

  @Post(':id/etapas/:etapaId/mover')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  moverEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: moverEtapaSchema }) dados: MoverEtapaValidado,
  ): Promise<PlanoIndividual> {
    return this.trilhas.moverEtapaDoPlano(contexto, id, etapaId, dados.posicao);
  }

  @Post(':id/etapas/:etapaId/remover')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  removerEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
  ): Promise<PlanoIndividual> {
    return this.trilhas.removerEtapaDoPlano(contexto, id, etapaId);
  }

  /** "Assistiu x executou": substitui o registro da etapa. */
  @Put(':id/etapas/:etapaId/registro')
  @ExigePermissao({ trilha: ['registrar'] })
  registrarEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: registrarEtapaDoPlanoSchema }) dados: RegistrarEtapaDoPlanoValidado,
  ): Promise<PlanoIndividual> {
    return this.trilhas.registrarEtapaDoPlano(contexto, id, etapaId, dados);
  }
}

/** Trilhas padrão da unidade (`/trilhas`). */
@Controller('trilhas')
export class TrilhasController {
  constructor(private readonly trilhas: TrilhasService) {}

  /** A lista inteira cabe numa resposta: a unidade tem no máximo MAXIMO_DE_TRILHAS_POR_UNIDADE trilhas. */
  @Get()
  @ExigePermissao({ trilha: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarTrilhasQuerySchema }) filtros: ListarTrilhasQueryValidada,
  ): Promise<Trilha[]> {
    return this.trilhas.listarTrilhas(contexto, filtros);
  }

  @Post()
  @ExigePermissao({ trilha: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarTrilhaSchema }) dados: CriarTrilhaValidada,
  ): Promise<Trilha> {
    return this.trilhas.criarTrilha(contexto, dados);
  }

  @Get(':id')
  @ExigePermissao({ trilha: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Trilha> {
    return this.trilhas.buscarTrilha(contexto, id);
  }

  @Patch(':id')
  @ExigePermissao({ trilha: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarTrilhaSchema }) dados: AtualizarTrilhaValidada,
  ): Promise<Trilha> {
    return this.trilhas.atualizarTrilha(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  arquivar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Trilha> {
    return this.trilhas.arquivarTrilha(contexto, id);
  }

  @Post(':id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  desarquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Trilha> {
    return this.trilhas.desarquivarTrilha(contexto, id);
  }

  @Post(':id/etapas')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  incluirEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: etapaSchema }) dados: EtapaValidada,
  ): Promise<Trilha> {
    return this.trilhas.incluirEtapaNaTrilha(contexto, id, dados);
  }

  @Put(':id/etapas/:etapaId')
  @ExigePermissao({ trilha: ['editar'] })
  alterarEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: etapaSchema }) dados: EtapaValidada,
  ): Promise<Trilha> {
    return this.trilhas.alterarEtapaDaTrilha(contexto, id, etapaId, dados);
  }

  @Post(':id/etapas/:etapaId/mover')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  moverEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
    @Body({ schema: moverEtapaSchema }) dados: MoverEtapaValidado,
  ): Promise<Trilha> {
    return this.trilhas.moverEtapaDaTrilha(contexto, id, etapaId, dados.posicao);
  }

  @Post(':id/etapas/:etapaId/remover')
  @HttpCode(200)
  @ExigePermissao({ trilha: ['editar'] })
  removerEtapa(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('etapaId', { schema: idSchema }) etapaId: string,
  ): Promise<Trilha> {
    return this.trilhas.removerEtapaDaTrilha(contexto, id, etapaId);
  }
}
