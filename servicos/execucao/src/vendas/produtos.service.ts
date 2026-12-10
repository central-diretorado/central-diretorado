/**
 * Regras do catálogo de produtos (docs/servicos/execucao.md#vendas e ADR 0031).
 *
 * - O catálogo é da unidade. O nome é único na unidade, sem diferença de maiúsculas, contando os arquivados.
 * - Produto arquivado é somente leitura e não entra em venda nova; as vendas antigas continuam apontando para ele.
 * - Mudar preço ou custo não altera vendas já registradas: cada item guarda os valores da hora.
 */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AtualizarProdutoValidado,
  CriarProdutoValidado,
  ListarProdutosQueryValidada,
  Pagina,
  Produto,
} from '@central/contratos';
import type { ContextoDaUnidade } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { ProdutosRepository } from './produtos.repository.js';

const naoEncontrado = () =>
  new NotFoundException({ codigo: 'PRODUTO_NAO_ENCONTRADO', message: 'Produto não encontrado.' });

const arquivado = () =>
  new ConflictException({
    codigo: 'PRODUTO_ARQUIVADO',
    message: 'Este produto está arquivado. Desarquive para alterá-lo.',
  });

/** Traduz o nome repetido para uma mensagem útil (sem expor dados nem SQL). */
function traduzirErroDeGravacao(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && erroDoBanco.restricao === 'produto_nome_un') {
    throw new ConflictException({
      codigo: 'PRODUTO_DUPLICADO',
      message: 'Já existe um produto com este nome no catálogo (veja também os arquivados).',
      erros: [{ campo: 'nome', mensagem: 'Já existe um produto com este nome.' }],
    });
  }
  throw erro;
}

@Injectable()
export class ProdutosService {
  constructor(private readonly repositorio: ProdutosRepository) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarProdutosQueryValidada): Promise<Pagina<Produto>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Produto> {
    // Produto de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrado = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrado) throw naoEncontrado();
    return encontrado;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarProdutoValidado): Promise<Produto> {
    return this.repositorio
      .naUnidade(contexto, (tx) => this.repositorio.inserir(tx, contexto, dados))
      .catch(traduzirErroDeGravacao);
  }

  atualizar(contexto: ContextoDaUnidade, id: string, dados: AtualizarProdutoValidado): Promise<Produto> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        const atual = await this.repositorio.bloquear(tx, contexto, id);
        if (!atual) throw naoEncontrado();
        if (atual.arquivadoEm) throw arquivado();
        const atualizado = await this.repositorio.atualizar(tx, contexto, id, dados);
        if (!atualizado) throw naoEncontrado();
        return atualizado;
      })
      .catch(traduzirErroDeGravacao);
  }

  /** Arquivar ou desarquivar quem já está assim não muda nada (idempotente). */
  definirArquivamento(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Produto> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrado();
      const resultado =
        Boolean(atual.arquivadoEm) === arquivar
          ? await this.repositorio.buscar(tx, contexto, id)
          : await this.repositorio.definirArquivamento(tx, contexto, id, arquivar);
      if (!resultado) throw naoEncontrado();
      return resultado;
    });
  }
}
