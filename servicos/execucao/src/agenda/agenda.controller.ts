/**
 * Rotas da agenda (referência: docs/api/referencia.md#agenda).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  atualizarCompromissoSchema,
  criarCompromissoSchema,
  idSchema,
  listarCompromissosQuerySchema,
  type AtualizarCompromissoValidado,
  type Compromisso,
  type CriarCompromissoValidado,
  type ListarCompromissosQueryValidada,
  type Pagina,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { AgendaService } from './agenda.service.js';

@Controller('agenda')
export class AgendaController {
  constructor(private readonly agenda: AgendaService) {}

  @Get()
  @ExigePermissao({ compromisso: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarCompromissosQuerySchema }) filtros: ListarCompromissosQueryValidada,
  ): Promise<Pagina<Compromisso>> {
    return this.agenda.listar(contexto, filtros);
  }

  @Get(':id')
  @ExigePermissao({ compromisso: ['ler'] })
  buscar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Compromisso> {
    return this.agenda.buscar(contexto, id);
  }

  @Post()
  @ExigePermissao({ compromisso: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarCompromissoSchema }) dados: CriarCompromissoValidado,
  ): Promise<Compromisso> {
    return this.agenda.criar(contexto, dados);
  }

  @Patch(':id')
  @ExigePermissao({ compromisso: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarCompromissoSchema }) dados: AtualizarCompromissoValidado,
  ): Promise<Compromisso> {
    return this.agenda.atualizar(contexto, id, dados);
  }

  @Post(':id/reativacao')
  @HttpCode(200)
  @ExigePermissao({ compromisso: ['editar'] })
  reativar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Compromisso> {
    return this.agenda.reativar(contexto, id);
  }
}
