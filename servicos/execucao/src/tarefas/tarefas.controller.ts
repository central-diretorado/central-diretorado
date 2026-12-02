/**
 * Rotas das tarefas (referência: docs/api/referencia.md#tarefas).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  atualizarTarefaSchema,
  concluirTarefaSchema,
  criarTarefaSchema,
  idSchema,
  listarTarefasQuerySchema,
  type AtualizarTarefaValidada,
  type ConcluirTarefaValidada,
  type CriarTarefaValidada,
  type ListarTarefasQueryValidada,
  type Pagina,
  type ResumoTarefas,
  type Tarefa,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { TarefasService } from './tarefas.service.js';

@Controller('tarefas')
export class TarefasController {
  constructor(private readonly tarefas: TarefasService) {}

  @Get()
  @ExigePermissao({ tarefa: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarTarefasQuerySchema }) filtros: ListarTarefasQueryValidada,
  ): Promise<Pagina<Tarefa>> {
    return this.tarefas.listar(contexto, filtros);
  }

  @Get('resumo')
  @ExigePermissao({ tarefa: ['ler'] })
  resumo(@Contexto() contexto: ContextoDaRequisicao): Promise<ResumoTarefas> {
    return this.tarefas.resumo(contexto);
  }

  @Get(':id')
  @ExigePermissao({ tarefa: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Tarefa> {
    return this.tarefas.buscar(contexto, id);
  }

  @Post()
  @ExigePermissao({ tarefa: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarTarefaSchema }) dados: CriarTarefaValidada,
  ): Promise<Tarefa> {
    return this.tarefas.criar(contexto, dados);
  }

  @Patch(':id')
  @ExigePermissao({ tarefa: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarTarefaSchema }) dados: AtualizarTarefaValidada,
  ): Promise<Tarefa> {
    return this.tarefas.atualizar(contexto, id, dados);
  }

  @Post(':id/conclusao')
  @HttpCode(200)
  @ExigePermissao({ tarefa: ['editar'] })
  concluir(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: concluirTarefaSchema }) dados: ConcluirTarefaValidada,
  ): Promise<Tarefa> {
    return this.tarefas.concluir(contexto, id, dados);
  }

  @Post(':id/reabertura')
  @HttpCode(200)
  @ExigePermissao({ tarefa: ['editar'] })
  reabrir(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Tarefa> {
    return this.tarefas.reabrir(contexto, id);
  }
}
