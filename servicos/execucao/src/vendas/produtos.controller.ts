/**
 * Rotas do catálogo de produtos (referência: docs/api/referencia.md#vendas).
 * Chegam pelo gateway com o token de contexto já verificado; unidade e usuário vêm SEMPRE do contexto.
 */
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  atualizarProdutoSchema,
  criarProdutoSchema,
  idSchema,
  listarProdutosQuerySchema,
  type AtualizarProdutoValidado,
  type CriarProdutoValidado,
  type ListarProdutosQueryValidada,
  type Pagina,
  type Produto,
} from '@central/contratos';
import { Contexto, type ContextoDaRequisicao, ExigePermissao } from '@central/nucleo/acesso';
import { ProdutosService } from './produtos.service.js';

@Controller('produtos')
export class ProdutosController {
  constructor(private readonly produtos: ProdutosService) {}

  @Get()
  @ExigePermissao({ produto: ['ler'] })
  listar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Query({ schema: listarProdutosQuerySchema }) filtros: ListarProdutosQueryValidada,
  ): Promise<Pagina<Produto>> {
    return this.produtos.listar(contexto, filtros);
  }

  @Post()
  @ExigePermissao({ produto: ['criar'] })
  criar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Body({ schema: criarProdutoSchema }) dados: CriarProdutoValidado,
  ): Promise<Produto> {
    return this.produtos.criar(contexto, dados);
  }

  @Get(':id')
  @ExigePermissao({ produto: ['ler'] })
  buscar(@Contexto() contexto: ContextoDaRequisicao, @Param('id', { schema: idSchema }) id: string): Promise<Produto> {
    return this.produtos.buscar(contexto, id);
  }

  @Patch(':id')
  @ExigePermissao({ produto: ['editar'] })
  atualizar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: atualizarProdutoSchema }) dados: AtualizarProdutoValidado,
  ): Promise<Produto> {
    return this.produtos.atualizar(contexto, id, dados);
  }

  @Post(':id/arquivar')
  @HttpCode(200)
  @ExigePermissao({ produto: ['editar'] })
  arquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Produto> {
    return this.produtos.definirArquivamento(contexto, id, true);
  }

  @Post(':id/desarquivar')
  @HttpCode(200)
  @ExigePermissao({ produto: ['editar'] })
  desarquivar(
    @Contexto() contexto: ContextoDaRequisicao,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<Produto> {
    return this.produtos.definirArquivamento(contexto, id, false);
  }
}
