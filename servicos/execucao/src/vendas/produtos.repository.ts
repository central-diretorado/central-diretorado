/**
 * Acesso a dados do catálogo de produtos. Mesmo padrão das clientes: a transação vem aberta com `naUnidade(...)`
 * (RLS ativo) e as consultas filtram por unidade_id também. Uma consulta depois da outra: a transação tem uma
 * conexão só.
 */
import { Injectable } from '@nestjs/common';
import type {
  AtualizarProdutoValidado,
  COLUNAS_ORDENAVEIS_DE_PRODUTOS,
  CriarProdutoValidado,
  ListarProdutosQueryValidada,
  Pagina,
  Produto,
} from '@central/contratos';
import { Banco, ordenarPela, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, eq, ilike, inArray, isNotNull, isNull, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { produto } from './vendas.schema.js';

/** Escapa curingas do LIKE (% e _) para que a busca seja literal. */
function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

const colunasDoProduto = {
  id: produto.id,
  nome: produto.nome,
  precoEmCentavos: produto.precoEmCentavos,
  custoEmCentavos: produto.custoEmCentavos,
  arquivadoEm: produto.arquivadoEm,
  criadoEm: produto.criadoEm,
  atualizadoEm: produto.atualizadoEm,
};

interface LinhaDoProduto {
  id: string;
  nome: string;
  precoEmCentavos: number;
  custoEmCentavos: number | null;
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

function paraProduto(linha: LinhaDoProduto): Produto {
  return {
    id: linha.id,
    nome: linha.nome,
    precoEmCentavos: linha.precoEmCentavos,
    custoEmCentavos: linha.custoEmCentavos,
    arquivadoEm: linha.arquivadoEm?.toISOString() ?? null,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

/** O que a venda precisa saber de um produto do catálogo. */
export interface ProdutoParaVenda {
  id: string;
  nome: string;
  arquivadoEm: Date | null;
}

/** O nome sem diferença de maiúsculas, como a regra de nome único da unidade. */
const nomeSemMaiusculas = sql`lower(${produto.nome})`;

/** O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. */
const ordenaveis = {
  nome: nomeSemMaiusculas,
  precoEmCentavos: produto.precoEmCentavos,
} satisfies Record<(typeof COLUNAS_ORDENAVEIS_DE_PRODUTOS)[number], SQLWrapper>;

@Injectable()
export class ProdutosRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Produto | undefined> {
    const [linha] = await tx
      .select(colunasDoProduto)
      .from(produto)
      .where(and(eq(produto.unidadeId, contexto.unidadeId), eq(produto.id, id)))
      .limit(1);
    return linha ? paraProduto(linha) : undefined;
  }

  /** Lê se o produto está arquivado e BLOQUEIA a linha até o fim da transação. */
  async bloquear(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ arquivadoEm: Date | null } | undefined> {
    const [linha] = await tx
      .select({ arquivadoEm: produto.arquivadoEm })
      .from(produto)
      .where(and(eq(produto.unidadeId, contexto.unidadeId), eq(produto.id, id)))
      .for('update');
    return linha;
  }

  async listar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarProdutosQueryValidada,
  ): Promise<Pagina<Produto>> {
    const condicoes: (SQL | undefined)[] = [eq(produto.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativos') condicoes.push(isNull(produto.arquivadoEm));
    if (filtros.situacao === 'arquivados') condicoes.push(isNotNull(produto.arquivadoEm));
    if (filtros.busca) condicoes.push(ilike(produto.nome, `%${escaparLike(filtros.busca)}%`));
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(produto).where(filtro);
    // A coluna pedida vem primeiro; a ordem de sempre desempata, e o id deixa a paginação estável.
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];
    const linhas = await tx
      .select(colunasDoProduto)
      .from(produto)
      .where(filtro)
      .orderBy(...pedida, asc(nomeSemMaiusculas), asc(produto.id))
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: linhas.map(paraProduto),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  /** Produtos da unidade com estes IDs (os que não existem ou são de outra unidade não voltam). */
  async paraVenda(tx: Transacao, contexto: ContextoDaUnidade, ids: string[]): Promise<Map<string, ProdutoParaVenda>> {
    if (ids.length === 0) return new Map();
    const linhas = await tx
      .select({ id: produto.id, nome: produto.nome, arquivadoEm: produto.arquivadoEm })
      .from(produto)
      .where(and(eq(produto.unidadeId, contexto.unidadeId), inArray(produto.id, ids)));
    return new Map(linhas.map((linha) => [linha.id, linha]));
  }

  async inserir(tx: Transacao, contexto: ContextoDaUnidade, dados: CriarProdutoValidado): Promise<Produto> {
    const [criado] = await tx
      .insert(produto)
      .values({
        nome: dados.nome,
        precoEmCentavos: dados.precoEmCentavos,
        custoEmCentavos: dados.custoEmCentavos ?? null,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning(colunasDoProduto);
    if (!criado) throw new Error('Produto criado não foi devolvido pelo banco.');
    return paraProduto(criado);
  }

  atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarProdutoValidado,
  ): Promise<Produto | undefined> {
    return this.gravar(tx, contexto, id, dados);
  }

  definirArquivamento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    arquivar: boolean,
  ): Promise<Produto | undefined> {
    return this.gravar(tx, contexto, id, { arquivadoEm: arquivar ? new Date() : null });
  }

  private async gravar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: Partial<typeof produto.$inferInsert>,
  ): Promise<Produto | undefined> {
    const [atualizado] = await tx
      .update(produto)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(produto.unidadeId, contexto.unidadeId), eq(produto.id, id)))
      .returning(colunasDoProduto);
    return atualizado ? paraProduto(atualizado) : undefined;
  }
}
