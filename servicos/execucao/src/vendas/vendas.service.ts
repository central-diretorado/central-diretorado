/**
 * Regras das vendas (docs/servicos/execucao.md#vendas e ADR 0031).
 *
 * - A venda é de uma cliente ativa da unidade, num dia que não está no futuro, com itens de produtos ativos do
 *   catálogo. O nome do produto vem do catálogo; preço e custo, do corpo (a tela sugere os do catálogo).
 * - A venda não é editada. Corrigir é cancelar com um motivo da lista e registrar de novo, apontando para a
 *   cancelada (cada cancelada é substituída uma vez só).
 * - Recebimento: data e valor, nunca no futuro e nunca além do saldo. O lançado por engano é removido (fica marcado).
 * - Cancelamento com dinheiro recebido: no erro de lançamento, remova antes os recebimentos (também foram engano); na
 *   devolução e na desistência, o recebido vira um estorno com o dia informado.
 * - Venda cancelada é somente leitura e não entra em nenhum indicador.
 * - Tudo o que muda uma venda bloqueia a linha dela na transação: duas pessoas vão uma de cada vez.
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  formatarDia,
  formatarReais,
  hojeNoFuso,
  MOTIVOS_COM_ESTORNO,
  type CancelarVendaValidada,
  type CriarVendaValidada,
  type ListarVendasQueryValidada,
  type Pagina,
  type RegistrarRecebimentoValidado,
  type ResumoDasVendas,
  type Venda,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { ProdutosRepository } from './produtos.repository.js';
import { recebidoLiquido, VendasRepository, type ItemParaGravar } from './vendas.repository.js';

const naoEncontrada = () => new NotFoundException({ codigo: 'VENDA_NAO_ENCONTRADA', message: 'Venda não encontrada.' });

const cancelada = () =>
  new ConflictException({ codigo: 'VENDA_CANCELADA', message: 'Esta venda está cancelada e não pode ser alterada.' });

const noFuturo = (campo: string) =>
  new UnprocessableEntityException({
    codigo: 'DATA_NO_FUTURO',
    message: 'A data não pode estar no futuro.',
    erros: [{ campo, mensagem: 'Use a data de hoje ou uma data passada.' }],
  });

const jaSubstituida = () =>
  new ConflictException({
    codigo: 'VENDA_JA_SUBSTITUIDA',
    message: 'Esta venda cancelada já foi registrada de novo.',
  });

/** Duas substituições da mesma venda ao mesmo tempo: a restrição única do banco segura a segunda. */
function traduzirErroDeGravacao(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && erroDoBanco.restricao === 'venda_substitui_un') {
    throw jaSubstituida();
  }
  throw erro;
}

@Injectable()
export class VendasService {
  constructor(
    private readonly repositorio: VendasRepository,
    private readonly produtos: ProdutosRepository,
  ) {}

  listar(contexto: ContextoDaUnidade, filtros: ListarVendasQueryValidada): Promise<Pagina<Venda>> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listar(tx, contexto, filtros));
  }

  resumo(contexto: ContextoDaUnidade, mes: string): Promise<ResumoDasVendas> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.resumo(tx, contexto, mes));
  }

  async buscar(contexto: ContextoDaUnidade, id: string): Promise<Venda> {
    // Venda de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrada = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscar(tx, contexto, id));
    if (!encontrada) throw naoEncontrada();
    return encontrada;
  }

  criar(contexto: ContextoDaUnidade, dados: CriarVendaValidada): Promise<Venda> {
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        if (dados.data > hojeNoFuso()) throw noFuturo('data');
        const situacao = await this.repositorio.situacaoDaCliente(tx, contexto, dados.clienteId);
        if (!situacao) {
          throw new NotFoundException({ codigo: 'CLIENTE_NAO_ENCONTRADA', message: 'Cliente não encontrada.' });
        }
        if (situacao.arquivadaEm) {
          throw new ConflictException({
            codigo: 'CLIENTE_ARQUIVADA',
            message: 'Esta cliente está arquivada. Desarquive a ficha para registrar a venda.',
          });
        }
        if (dados.substituiVendaId) await this.conferirSubstituicao(tx, contexto, dados.substituiVendaId);
        const itens = await this.itensParaGravar(tx, contexto, dados);
        const id = await this.repositorio.inserir(
          tx,
          contexto,
          { clienteId: dados.clienteId, data: dados.data, substituiVendaId: dados.substituiVendaId ?? null },
          itens,
        );
        return this.reler(tx, contexto, id);
      })
      .catch(traduzirErroDeGravacao);
  }

  registrarRecebimento(contexto: ContextoDaUnidade, id: string, dados: RegistrarRecebimentoValidado): Promise<Venda> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrada();
      if (atual.canceladaEm) throw cancelada();
      if (dados.data > hojeNoFuso()) throw noFuturo('data');
      const total = await this.repositorio.total(tx, contexto, id);
      const recebido = recebidoLiquido(await this.repositorio.movimentos(tx, contexto, id));
      const saldo = total - recebido;
      if (saldo <= 0) {
        throw new ConflictException({ codigo: 'VENDA_JA_RECEBIDA', message: 'Esta venda já está toda recebida.' });
      }
      if (dados.valorEmCentavos > saldo) {
        throw new UnprocessableEntityException({
          codigo: 'VALOR_ACIMA_DO_SALDO',
          message: `O valor passa do que falta receber (${formatarReais(saldo)}).`,
          erros: [{ campo: 'valorEmCentavos', mensagem: `Falta receber ${formatarReais(saldo)}.` }],
        });
      }
      await this.repositorio.registrarMovimento(tx, contexto, id, {
        tipo: 'recebimento',
        data: dados.data,
        valorEmCentavos: dados.valorEmCentavos,
      });
      return this.reler(tx, contexto, id);
    });
  }

  /** Remover um recebimento já removido não muda nada (idempotente). Estorno não se remove. */
  removerRecebimento(contexto: ContextoDaUnidade, id: string, movimentoId: string): Promise<Venda> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrada();
      if (atual.canceladaEm) throw cancelada();
      const movimento = (await this.repositorio.movimentos(tx, contexto, id)).find((item) => item.id === movimentoId);
      if (!movimento || movimento.tipo !== 'recebimento') {
        throw new NotFoundException({ codigo: 'RECEBIMENTO_NAO_ENCONTRADO', message: 'Recebimento não encontrado.' });
      }
      if (movimento.removidoEm === null) await this.repositorio.removerRecebimento(tx, contexto, id, movimentoId);
      return this.reler(tx, contexto, id);
    });
  }

  cancelar(contexto: ContextoDaUnidade, id: string, dados: CancelarVendaValidada): Promise<Venda> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquear(tx, contexto, id);
      if (!atual) throw naoEncontrada();
      if (atual.canceladaEm) {
        throw new ConflictException({ codigo: 'VENDA_JA_CANCELADA', message: 'Esta venda já está cancelada.' });
      }
      const movimentos = await this.repositorio.movimentos(tx, contexto, id);
      const recebido = recebidoLiquido(movimentos);
      if (recebido > 0) {
        if (!MOTIVOS_COM_ESTORNO.includes(dados.motivo)) {
          throw new ConflictException({
            codigo: 'VENDA_COM_RECEBIMENTOS',
            message:
              'Remova antes os recebimentos lançados por engano. Se o dinheiro voltou para a cliente, escolha devolução ou desistência.',
          });
        }
        const dataDoEstorno = this.conferirDataDoEstorno(dados.dataDoEstorno, movimentos);
        // O que entrou sai de novo, com data e valor: o histórico mostra as duas coisas.
        await this.repositorio.registrarMovimento(tx, contexto, id, {
          tipo: 'estorno',
          data: dataDoEstorno,
          valorEmCentavos: recebido,
        });
      }
      await this.repositorio.cancelar(tx, contexto, id, dados.motivo);
      return this.reler(tx, contexto, id);
    });
  }

  /** A venda substituída existe, está cancelada e ainda não foi registrada de novo. Fica bloqueada até o fim. */
  private async conferirSubstituicao(tx: Transacao, contexto: ContextoDaUnidade, substituiVendaId: string) {
    const original = await this.repositorio.bloquear(tx, contexto, substituiVendaId);
    if (!original) {
      throw new UnprocessableEntityException({
        codigo: 'VENDA_SUBSTITUIDA_NAO_ENCONTRADA',
        message: 'A venda que esta substituiria não foi encontrada.',
        erros: [{ campo: 'substituiVendaId', mensagem: 'Venda não encontrada.' }],
      });
    }
    if (!original.canceladaEm) {
      throw new ConflictException({
        codigo: 'VENDA_NAO_CANCELADA',
        message: 'Só uma venda cancelada pode ser registrada de novo.',
      });
    }
    if (await this.repositorio.substituta(tx, contexto, substituiVendaId)) throw jaSubstituida();
  }

  /** Cada item precisa de um produto ativo do catálogo da unidade; o nome vem de lá. */
  private async itensParaGravar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: CriarVendaValidada,
  ): Promise<ItemParaGravar[]> {
    const catalogo = await this.produtos.paraVenda(tx, contexto, [
      ...new Set(dados.itens.map((item) => item.produtoId)),
    ]);
    const erros: { campo: string; mensagem: string }[] = [];
    const itens = dados.itens.map((item, indice) => {
      const produto = catalogo.get(item.produtoId);
      if (!produto) erros.push({ campo: `itens.${indice}.produtoId`, mensagem: 'Produto não encontrado.' });
      else if (produto.arquivadoEm) {
        erros.push({ campo: `itens.${indice}.produtoId`, mensagem: 'Produto arquivado: desarquive no catálogo.' });
      }
      return {
        produtoId: item.produtoId,
        nomeDoProduto: produto?.nome ?? '',
        quantidade: item.quantidade,
        precoUnitarioEmCentavos: item.precoUnitarioEmCentavos,
        custoUnitarioEmCentavos: item.custoUnitarioEmCentavos,
      };
    });
    if (erros.length > 0) {
      throw new UnprocessableEntityException({
        codigo: 'PRODUTO_INDISPONIVEL',
        message: 'Algum produto da venda não está disponível no catálogo.',
        erros,
      });
    }
    return itens;
  }

  /** O estorno tem dia informado, não fica no futuro nem antes do último recebimento. */
  private conferirDataDoEstorno(
    dataDoEstorno: string | undefined,
    movimentos: readonly { tipo: string; data: string; removidoEm: string | null }[],
  ): string {
    if (!dataDoEstorno) {
      throw new UnprocessableEntityException({
        codigo: 'DATA_DO_ESTORNO_OBRIGATORIA',
        message: 'Informe o dia em que o dinheiro voltou para a cliente.',
        erros: [{ campo: 'dataDoEstorno', mensagem: 'Informe o dia do estorno.' }],
      });
    }
    if (dataDoEstorno > hojeNoFuso()) throw noFuturo('dataDoEstorno');
    const ultimoRecebimento = movimentos
      .filter((movimento) => movimento.tipo === 'recebimento' && movimento.removidoEm === null)
      .map((movimento) => movimento.data)
      .sort()
      .at(-1);
    if (ultimoRecebimento && dataDoEstorno < ultimoRecebimento) {
      throw new UnprocessableEntityException({
        codigo: 'ESTORNO_ANTES_DO_RECEBIMENTO',
        message: `O estorno não pode ser antes do último recebimento (${formatarDia(ultimoRecebimento)}).`,
        erros: [{ campo: 'dataDoEstorno', mensagem: `Use ${formatarDia(ultimoRecebimento)} ou uma data posterior.` }],
      });
    }
    return dataDoEstorno;
  }

  private async reler(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Venda> {
    const encontrada = await this.repositorio.buscar(tx, contexto, id);
    if (!encontrada) throw naoEncontrada();
    return encontrada;
  }
}
