/**
 * Acesso a dados das vendas. A transação vem aberta com `naUnidade(...)` (RLS ativo) e as consultas filtram por
 * unidade_id também. Uma consulta depois da outra: a transação tem uma conexão só (docs/guias/criar-servico.md).
 *
 * Total, recebido e situação são CALCULADOS (itens e movimentos), nunca gravados: não há como ficarem diferentes.
 * Somas em bigint (quantidade x preço pode passar do inteiro de 32 bits) e convertidas para número no fim.
 */
import { Injectable } from '@nestjs/common';
import type {
  COLUNAS_ORDENAVEIS_DE_VENDAS,
  ItemDaVenda,
  ListarVendasQueryValidada,
  MotivoDeCancelamento,
  MovimentoDaVenda,
  Pagina,
  ResumoDasVendas,
  TipoDeMovimento,
  Venda,
} from '@central/contratos';
import { somarMeses } from '@central/contratos';
import { Banco, ordenarPela, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { cliente } from '../clientes/clientes.schema.js';
import { itemDaVenda, movimentoDaVenda, venda } from './vendas.schema.js';

/** Soma dos itens de cada venda (subconsulta correlacionada, em bigint). */
const totalDaVenda = sql<string>`(select coalesce(sum(${itemDaVenda.quantidade}::bigint * ${itemDaVenda.precoUnitarioEmCentavos}), 0)
  from ${itemDaVenda}
  where ${itemDaVenda.unidadeId} = ${venda.unidadeId} and ${itemDaVenda.vendaId} = ${venda.id})`;

/** Recebido menos estornado, sem os recebimentos removidos (subconsulta correlacionada, em bigint). */
const recebidoDaVenda = sql<string>`(select coalesce(sum(case when ${movimentoDaVenda.tipo} = 'estorno'
    then -${movimentoDaVenda.valorEmCentavos}::bigint else ${movimentoDaVenda.valorEmCentavos}::bigint end), 0)
  from ${movimentoDaVenda}
  where ${movimentoDaVenda.unidadeId} = ${venda.unidadeId} and ${movimentoDaVenda.vendaId} = ${venda.id}
    and ${movimentoDaVenda.removidoEm} is null)`;

const colunasDaVenda = {
  id: venda.id,
  clienteId: venda.clienteId,
  nomeDaCliente: cliente.nome,
  data: venda.data,
  substituiVendaId: venda.substituiVendaId,
  canceladaEm: venda.canceladaEm,
  motivoDoCancelamento: venda.motivoDoCancelamento,
  canceladaPorNome: venda.canceladaPorNome,
  criadoPorNome: venda.criadoPorNome,
  criadoEm: venda.criadoEm,
};

interface LinhaDaVenda {
  id: string;
  clienteId: string;
  nomeDaCliente: string;
  data: string;
  substituiVendaId: string | null;
  canceladaEm: Date | null;
  motivoDoCancelamento: string | null;
  canceladaPorNome: string | null;
  criadoPorNome: string;
  criadoEm: Date;
}

const colunasDoItem = {
  id: itemDaVenda.id,
  vendaId: itemDaVenda.vendaId,
  produtoId: itemDaVenda.produtoId,
  nomeDoProduto: itemDaVenda.nomeDoProduto,
  quantidade: itemDaVenda.quantidade,
  precoUnitarioEmCentavos: itemDaVenda.precoUnitarioEmCentavos,
  custoUnitarioEmCentavos: itemDaVenda.custoUnitarioEmCentavos,
};

type LinhaDoItem = Omit<ItemDaVenda, 'totalEmCentavos'> & { vendaId: string };

const colunasDoMovimento = {
  id: movimentoDaVenda.id,
  vendaId: movimentoDaVenda.vendaId,
  tipo: movimentoDaVenda.tipo,
  data: movimentoDaVenda.data,
  valorEmCentavos: movimentoDaVenda.valorEmCentavos,
  registradoEm: movimentoDaVenda.registradoEm,
  registradoPorNome: movimentoDaVenda.registradoPorNome,
  removidoEm: movimentoDaVenda.removidoEm,
  removidoPorNome: movimentoDaVenda.removidoPorNome,
};

interface LinhaDoMovimento {
  id: string;
  vendaId: string;
  tipo: string;
  data: string;
  valorEmCentavos: number;
  registradoEm: Date;
  registradoPorNome: string;
  removidoEm: Date | null;
  removidoPorNome: string | null;
}

function paraMovimento(linha: LinhaDoMovimento): MovimentoDaVenda {
  return {
    id: linha.id,
    tipo: linha.tipo as TipoDeMovimento,
    data: linha.data,
    valorEmCentavos: linha.valorEmCentavos,
    registradoEm: linha.registradoEm.toISOString(),
    registradoPorNome: linha.registradoPorNome,
    removidoEm: linha.removidoEm?.toISOString() ?? null,
    removidoPorNome: linha.removidoPorNome,
  };
}

/** Recebido menos estornado, sem os removidos. */
export function recebidoLiquido(
  movimentos: readonly Pick<MovimentoDaVenda, 'tipo' | 'valorEmCentavos' | 'removidoEm'>[],
) {
  return movimentos
    .filter((movimento) => movimento.removidoEm === null)
    .reduce((soma, movimento) => soma + (movimento.tipo === 'estorno' ? -1 : 1) * movimento.valorEmCentavos, 0);
}

function montarVenda(
  linha: LinhaDaVenda,
  itens: readonly LinhaDoItem[],
  movimentos: readonly LinhaDoMovimento[],
  substituidaPorVendaId: string | null,
): Venda {
  const itensDaVenda = itens.map(({ vendaId: _vendaId, ...item }) => ({
    ...item,
    totalEmCentavos: item.quantidade * item.precoUnitarioEmCentavos,
  }));
  const totalEmCentavos = itensDaVenda.reduce((soma, item) => soma + item.totalEmCentavos, 0);
  const custoEmCentavos = itensDaVenda.every((item) => item.custoUnitarioEmCentavos !== null)
    ? itensDaVenda.reduce((soma, item) => soma + item.quantidade * (item.custoUnitarioEmCentavos ?? 0), 0)
    : null;
  const movimentosDaVenda = movimentos.map(paraMovimento);
  const recebidoEmCentavos = recebidoLiquido(movimentosDaVenda);
  const cancelada = linha.canceladaEm !== null;
  return {
    id: linha.id,
    clienteId: linha.clienteId,
    nomeDaCliente: linha.nomeDaCliente,
    data: linha.data,
    itens: itensDaVenda,
    totalEmCentavos,
    custoEmCentavos,
    recebidoEmCentavos,
    saldoEmCentavos: cancelada ? 0 : Math.max(totalEmCentavos - recebidoEmCentavos, 0),
    situacao: cancelada ? 'cancelada' : recebidoEmCentavos >= totalEmCentavos ? 'recebida' : 'a_receber',
    movimentos: movimentosDaVenda,
    cancelamento:
      linha.canceladaEm && linha.motivoDoCancelamento && linha.canceladaPorNome
        ? {
            motivo: linha.motivoDoCancelamento as MotivoDeCancelamento,
            canceladaEm: linha.canceladaEm.toISOString(),
            canceladaPorNome: linha.canceladaPorNome,
          }
        : null,
    substituiVendaId: linha.substituiVendaId,
    substituidaPorVendaId,
    registradaPorNome: linha.criadoPorNome,
    criadoEm: linha.criadoEm.toISOString(),
  };
}

/** Agrupa linhas pelo ID da venda, mantendo a ordem. */
function porVenda<T extends { vendaId: string }>(linhas: readonly T[]): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const linha of linhas) {
    const grupo = grupos.get(linha.vendaId);
    if (grupo) grupo.push(linha);
    else grupos.set(linha.vendaId, [linha]);
  }
  return grupos;
}

/** Linha da venda travada para uma alteração. */
export interface VendaBloqueada {
  clienteId: string;
  data: string;
  canceladaEm: Date | null;
}

/** Item pronto para gravar: os valores da hora e o nome do catálogo. */
export interface ItemParaGravar {
  produtoId: string;
  nomeDoProduto: string;
  quantidade: number;
  precoUnitarioEmCentavos: number;
  custoUnitarioEmCentavos: number | null;
}

/** O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. */
const ordenaveis = { data: venda.data } satisfies Record<(typeof COLUNAS_ORDENAVEIS_DE_VENDAS)[number], SQLWrapper>;

@Injectable()
export class VendasRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  /** A cliente da venda: se existe na unidade e se está arquivada. */
  async situacaoDaCliente(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    clienteId: string,
  ): Promise<{ arquivadaEm: Date | null } | undefined> {
    const [linha] = await tx
      .select({ arquivadaEm: cliente.arquivadaEm })
      .from(cliente)
      .where(and(eq(cliente.unidadeId, contexto.unidadeId), eq(cliente.id, clienteId)))
      .limit(1);
    return linha;
  }

  /**
   * Lê a venda e BLOQUEIA a linha até o fim da transação: recebimentos, remoções, cancelamento e substituição da
   * mesma venda acontecem um por vez (o total recebido nunca passa do total).
   */
  async bloquear(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<VendaBloqueada | undefined> {
    const [linha] = await tx
      .select({ clienteId: venda.clienteId, data: venda.data, canceladaEm: venda.canceladaEm })
      .from(venda)
      .where(and(eq(venda.unidadeId, contexto.unidadeId), eq(venda.id, id)))
      .for('update');
    return linha;
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Venda | undefined> {
    const [linha] = await tx
      .select(colunasDaVenda)
      .from(venda)
      .innerJoin(cliente, and(eq(cliente.unidadeId, venda.unidadeId), eq(cliente.id, venda.clienteId)))
      .where(and(eq(venda.unidadeId, contexto.unidadeId), eq(venda.id, id)))
      .limit(1);
    if (!linha) return undefined;
    const [encontrada] = await this.montar(tx, contexto, [linha]);
    return encontrada;
  }

  async listar(tx: Transacao, contexto: ContextoDaUnidade, filtros: ListarVendasQueryValidada): Promise<Pagina<Venda>> {
    const condicoes: (SQL | undefined)[] = [eq(venda.unidadeId, contexto.unidadeId)];
    if (filtros.mes) {
      condicoes.push(gte(venda.data, `${filtros.mes}-01`), lt(venda.data, `${somarMeses(filtros.mes, 1)}-01`));
    }
    if (filtros.clienteId) condicoes.push(eq(venda.clienteId, filtros.clienteId));
    if (filtros.situacao === 'canceladas') condicoes.push(isNotNull(venda.canceladaEm));
    if (filtros.situacao === 'a_receber')
      condicoes.push(isNull(venda.canceladaEm), sql`${recebidoDaVenda} < ${totalDaVenda}`);
    if (filtros.situacao === 'recebidas')
      condicoes.push(isNull(venda.canceladaEm), sql`${recebidoDaVenda} >= ${totalDaVenda}`);
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(venda).where(filtro);
    // A coluna pedida vem primeiro. A ordem de sempre (mais recente primeiro) desempata; o id deixa a paginação
    // estável.
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];
    const linhas = await tx
      .select(colunasDaVenda)
      .from(venda)
      .innerJoin(cliente, and(eq(cliente.unidadeId, venda.unidadeId), eq(cliente.id, venda.clienteId)))
      .where(filtro)
      .orderBy(...pedida, desc(venda.data), desc(venda.criadoEm), desc(venda.id))
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: await this.montar(tx, contexto, linhas),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  /** Grava a venda e os itens; devolve o ID. Autoria do token, nunca do corpo. */
  async inserir(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: { clienteId: string; data: string; substituiVendaId: string | null },
    itens: readonly ItemParaGravar[],
  ): Promise<string> {
    const [criada] = await tx
      .insert(venda)
      .values({
        unidadeId: contexto.unidadeId,
        clienteId: dados.clienteId,
        data: dados.data,
        substituiVendaId: dados.substituiVendaId,
        criadoPor: contexto.usuarioId,
        criadoPorNome: contexto.nome,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: venda.id });
    if (!criada) throw new Error('A venda não foi gravada.');
    await tx.insert(itemDaVenda).values(
      itens.map((item, posicao) => ({
        unidadeId: contexto.unidadeId,
        vendaId: criada.id,
        posicao,
        ...item,
      })),
    );
    return criada.id;
  }

  /** ID da venda que substituiu esta, se houver. */
  async substituta(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<string | undefined> {
    const [linha] = await tx
      .select({ id: venda.id })
      .from(venda)
      .where(and(eq(venda.unidadeId, contexto.unidadeId), eq(venda.substituiVendaId, id)))
      .limit(1);
    return linha?.id;
  }

  /** Movimentos da venda, na ordem em que foram registrados. */
  async movimentos(tx: Transacao, contexto: ContextoDaUnidade, vendaId: string): Promise<MovimentoDaVenda[]> {
    const linhas = await tx
      .select(colunasDoMovimento)
      .from(movimentoDaVenda)
      .where(and(eq(movimentoDaVenda.unidadeId, contexto.unidadeId), eq(movimentoDaVenda.vendaId, vendaId)))
      .orderBy(asc(movimentoDaVenda.registradoEm), asc(movimentoDaVenda.id));
    return linhas.map(paraMovimento);
  }

  /** Total dos itens de uma venda. */
  async total(tx: Transacao, contexto: ContextoDaUnidade, vendaId: string): Promise<number> {
    const [linha] = await tx
      .select({
        total: sql<string>`coalesce(sum(${itemDaVenda.quantidade}::bigint * ${itemDaVenda.precoUnitarioEmCentavos}), 0)`,
      })
      .from(itemDaVenda)
      .where(and(eq(itemDaVenda.unidadeId, contexto.unidadeId), eq(itemDaVenda.vendaId, vendaId)));
    return Number(linha?.total ?? 0);
  }

  /** Recebimento ou estorno. Quem registrou vem do token. */
  async registrarMovimento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    vendaId: string,
    movimento: { tipo: TipoDeMovimento; data: string; valorEmCentavos: number },
  ): Promise<void> {
    await tx.insert(movimentoDaVenda).values({
      unidadeId: contexto.unidadeId,
      vendaId,
      ...movimento,
      registradoPor: contexto.usuarioId,
      registradoPorNome: contexto.nome,
    });
  }

  /** Marca um recebimento como removido (a linha fica no histórico). */
  async removerRecebimento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    vendaId: string,
    movimentoId: string,
  ): Promise<void> {
    await tx
      .update(movimentoDaVenda)
      .set({ removidoEm: sql`now()`, removidoPor: contexto.usuarioId, removidoPorNome: contexto.nome })
      .where(
        and(
          eq(movimentoDaVenda.unidadeId, contexto.unidadeId),
          eq(movimentoDaVenda.vendaId, vendaId),
          eq(movimentoDaVenda.id, movimentoId),
          eq(movimentoDaVenda.tipo, 'recebimento'),
          isNull(movimentoDaVenda.removidoEm),
        ),
      );
  }

  async cancelar(tx: Transacao, contexto: ContextoDaUnidade, id: string, motivo: MotivoDeCancelamento): Promise<void> {
    await tx
      .update(venda)
      .set({
        canceladaEm: sql`now()`,
        motivoDoCancelamento: motivo,
        canceladaPor: contexto.usuarioId,
        canceladaPorNome: contexto.nome,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(venda.unidadeId, contexto.unidadeId), eq(venda.id, id)));
  }

  /**
   * Indicadores do mês, lidos na hora e SEM as vendas canceladas. Vendido, custo e itens sem custo vêm das vendas
   * com a data da compra no mês; recebido, dos recebimentos com data no mês; a receber, de todas as vendas abertas.
   */
  async resumo(tx: Transacao, contexto: ContextoDaUnidade, mes: string): Promise<ResumoDasVendas> {
    const inicio = `${mes}-01`;
    const fim = `${somarMeses(mes, 1)}-01`;
    const [vendas] = await tx
      .select({
        quantidadeDeVendas: sql<number>`count(distinct ${venda.id})::int`,
        clientesAtendidas: sql<number>`count(distinct ${venda.clienteId})::int`,
        vendido: sql<string>`coalesce(sum(${itemDaVenda.quantidade}::bigint * ${itemDaVenda.precoUnitarioEmCentavos}), 0)`,
        custo: sql<string>`coalesce(sum(${itemDaVenda.quantidade}::bigint * ${itemDaVenda.custoUnitarioEmCentavos}), 0)`,
        itensSemCusto: sql<number>`(count(*) filter (where ${itemDaVenda.custoUnitarioEmCentavos} is null))::int`,
      })
      .from(venda)
      .innerJoin(itemDaVenda, and(eq(itemDaVenda.unidadeId, venda.unidadeId), eq(itemDaVenda.vendaId, venda.id)))
      .where(
        and(
          eq(venda.unidadeId, contexto.unidadeId),
          isNull(venda.canceladaEm),
          gte(venda.data, inicio),
          lt(venda.data, fim),
        ),
      );
    const [recebido] = await tx
      .select({ total: sql<string>`coalesce(sum(${movimentoDaVenda.valorEmCentavos}::bigint), 0)` })
      .from(movimentoDaVenda)
      .innerJoin(venda, and(eq(venda.unidadeId, movimentoDaVenda.unidadeId), eq(venda.id, movimentoDaVenda.vendaId)))
      .where(
        and(
          eq(movimentoDaVenda.unidadeId, contexto.unidadeId),
          eq(movimentoDaVenda.tipo, 'recebimento'),
          isNull(movimentoDaVenda.removidoEm),
          isNull(venda.canceladaEm),
          gte(movimentoDaVenda.data, inicio),
          lt(movimentoDaVenda.data, fim),
        ),
      );
    const [aReceber] = await tx
      .select({ total: sql<string>`coalesce(sum(greatest(${totalDaVenda} - ${recebidoDaVenda}, 0)), 0)` })
      .from(venda)
      .where(and(eq(venda.unidadeId, contexto.unidadeId), isNull(venda.canceladaEm)));
    const vendido = Number(vendas?.vendido ?? 0);
    const custo = Number(vendas?.custo ?? 0);
    const itensSemCusto = vendas?.itensSemCusto ?? 0;
    return {
      mes,
      quantidadeDeVendas: vendas?.quantidadeDeVendas ?? 0,
      clientesAtendidas: vendas?.clientesAtendidas ?? 0,
      vendidoEmCentavos: vendido,
      custoEmCentavos: custo,
      itensSemCusto,
      lucroBrutoEmCentavos: itensSemCusto === 0 ? vendido - custo : null,
      recebidoNoMesEmCentavos: Number(recebido?.total ?? 0),
      aReceberEmCentavos: Number(aReceber?.total ?? 0),
    };
  }

  /** Completa as vendas com itens, movimentos e substituta, em três consultas (não uma por venda). */
  private async montar(tx: Transacao, contexto: ContextoDaUnidade, linhas: readonly LinhaDaVenda[]): Promise<Venda[]> {
    if (linhas.length === 0) return [];
    const ids = linhas.map((linha) => linha.id);
    const itens = await tx
      .select(colunasDoItem)
      .from(itemDaVenda)
      .where(and(eq(itemDaVenda.unidadeId, contexto.unidadeId), inArray(itemDaVenda.vendaId, ids)))
      .orderBy(asc(itemDaVenda.vendaId), asc(itemDaVenda.posicao));
    const movimentos = await tx
      .select(colunasDoMovimento)
      .from(movimentoDaVenda)
      .where(and(eq(movimentoDaVenda.unidadeId, contexto.unidadeId), inArray(movimentoDaVenda.vendaId, ids)))
      .orderBy(asc(movimentoDaVenda.registradoEm), asc(movimentoDaVenda.id));
    const substitutas = await tx
      .select({ id: venda.id, substituiVendaId: venda.substituiVendaId })
      .from(venda)
      .where(and(eq(venda.unidadeId, contexto.unidadeId), inArray(venda.substituiVendaId, ids)));
    const itensPorVenda = porVenda(itens);
    const movimentosPorVenda = porVenda(movimentos);
    const substitutaDe = new Map(substitutas.map((linha) => [linha.substituiVendaId, linha.id]));
    return linhas.map((linha) =>
      montarVenda(
        linha,
        itensPorVenda.get(linha.id) ?? [],
        movimentosPorVenda.get(linha.id) ?? [],
        substitutaDe.get(linha.id) ?? null,
      ),
    );
  }
}
