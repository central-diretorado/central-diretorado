/**
 * Rotas da Universidade MK (referência: docs/api/referencia.md#universidade-mk).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  atualizarCursoSchema,
  criarCursoSchema,
  idSchema,
  listarCursosQuerySchema,
  listarRegistrosDaConsultoraQuerySchema,
  listarRegistrosDoCursoQuerySchema,
  registrarCursoSchema,
  type AtualizarCursoValidado,
  type CriarCursoValidado,
  type Curso,
  type InclusaoDosCursosOficiais,
  type ListarCursosQueryValidada,
  type RegistrarCursoValidado,
  type RegistroDeCurso,
  type ResumoDosCursos,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { CursosService } from './cursos.service.js';

@Controller('cursos')
export class CursosController {
  constructor(private readonly cursos: CursosService) {}

  /** O catálogo inteiro cabe numa resposta: a unidade tem no máximo MAXIMO_DE_CURSOS_POR_UNIDADE cursos. */
  @Get()
  @ExigePermissao({ curso: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarCursosQuerySchema }) filtros: ListarCursosQueryValidada,
  ): Promise<Curso[]> {
    return this.cursos.listar(contexto, filtros);
  }

  @Get('resumo')
  @ExigePermissao({ curso: ['ler'] })
  resumo(@Contexto() contexto: ContextoDaRequisicao): Promise<ResumoDosCursos> {
    return this.cursos.resumo(contexto);
  }

  /** Registros de uma consultora em todos os cursos (perfil da consultora). */
  @Get('registros')
  @ExigePermissao({ curso: ['ler'] })
  registrosDaConsultora(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarRegistrosDaConsultoraQuerySchema }) filtros: { consultoraId: string },
  ): Promise<RegistroDeCurso[]> {
    return this.cursos.registrosDaConsultora(contexto, filtros.consultoraId);
  }

  @Post()
  @ExigePermissao({ curso: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarCursoSchema }) dados: CriarCursoValidado,
  ): Promise<Curso> {
    return this.cursos.criar(contexto, dados);
  }

  /** Inclui os 7 cursos oficiais que faltam no catálogo. Pedir de novo não duplica nada. */
  @Post('oficiais')
  @HttpCode(200)
  @ExigePermissao({ curso: ['criar'] })
  incluirOficiais(@Contexto() contexto: ContextoDaRequisicao): Promise<InclusaoDosCursosOficiais> {
    return this.cursos.incluirOficiais(contexto);
  }

  @Get(':id')
  @ExigePermissao({ curso: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Curso> {
    return this.cursos.buscar(contexto, id);
  }

  @Patch(':id')
  @ExigePermissao({ curso: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarCursoSchema }) dados: AtualizarCursoValidado,
  ): Promise<Curso> {
    return this.cursos.atualizar(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ curso: ['editar'] })
  arquivar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Curso> {
    return this.cursos.arquivar(contexto, id);
  }

  @Post(':id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ curso: ['editar'] })
  desarquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Curso> {
    return this.cursos.desarquivar(contexto, id);
  }

  /** Registros do curso para as consultoras informadas (as de uma página da lista da equipe). */
  @Get(':id/registros')
  @ExigePermissao({ curso: ['ler'] })
  registrosDoCurso(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Query({ schema: listarRegistrosDoCursoQuerySchema }) filtros: { consultoraIds: string[] },
  ): Promise<RegistroDeCurso[]> {
    return this.cursos.registrosDoCurso(contexto, id, filtros.consultoraIds);
  }

  /** Marca o status do curso para uma consultora: cria o registro ou substitui o atual (o histórico guarda). */
  @Put(':id/registros/:consultoraId')
  @ExigePermissao({ curso: ['registrar'] })
  registrar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Param('consultoraId', { schema: idSchema }) consultoraId: string,
    @Body({ schema: registrarCursoSchema }) dados: RegistrarCursoValidado,
  ): Promise<RegistroDeCurso> {
    return this.cursos.registrar(contexto, id, consultoraId, dados);
  }
}
