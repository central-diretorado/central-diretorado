/**
 * Funções das telas de vendas e do catálogo (tela 05), separadas dos componentes para serem testadas sem navegador.
 * Dinheiro: a tela mostra e lê em reais ("12,50"); a API recebe centavos (inteiros).
 */
import {
  formatarReais,
  lerReaisDigitados,
  MOTIVOS_COM_ESTORNO,
  type CancelarVenda,
  type CriarProduto,
  type ItemDaVendaEntrada,
  type MotivoDeCancelamento,
  type RegistrarRecebimento,
  type SituacaoDaVenda,
  type Venda,
} from '@central/contratos';

function texto(dados: FormData, nome: string): string {
  const valor = dados.get(nome);
  return typeof valor === 'string' ? valor.trim() : '';
}

/** "12,50" para preencher um campo de valor; `null` vira campo vazio. */
export function valorParaCampo(centavos: number | null | undefined): string {
  return centavos === null || centavos === undefined ? '' : formatarReais(centavos).replace('R$ ', '');
}

const VALOR_INVALIDO = 'Use um valor como 12,50.';

/**
 * Lê um valor em reais de um campo. Vazio vira `null` (ou erro, se obrigatório); texto que não é valor vira erro.
 * O erro sai no mesmo formato da API (campo -> mensagem), para o formulário mostrar igual.
 */
function lerValor(digitado: string, campo: string, obrigatorio: boolean, erros: Record<string, string>): number | null {
  if (digitado === '') {
    if (obrigatorio) erros[campo] = 'Informe o valor.';
    return null;
  }
  const centavos = lerReaisDigitados(digitado);
  if (centavos === null) erros[campo] = VALOR_INVALIDO;
  return centavos;
}

/** Dados do formulário do produto (cadastrar e editar), com os erros de valor já apontados no campo. */
export function dadosDoFormularioDeProduto(dados: FormData): { produto: CriarProduto; erros: Record<string, string> } {
  const erros: Record<string, string> = {};
  const precoEmCentavos = lerValor(texto(dados, 'preco'), 'precoEmCentavos', true, erros);
  const custoEmCentavos = lerValor(texto(dados, 'custo'), 'custoEmCentavos', false, erros);
  return {
    produto: { nome: texto(dados, 'nome'), precoEmCentavos: precoEmCentavos ?? 0, custoEmCentavos },
    erros,
  };
}

/** Uma linha do formulário da venda, como está na tela (texto digitado). */
export interface LinhaDaVenda {
  produtoId: string;
  quantidade: string;
  preco: string;
  custo: string;
}

/**
 * Itens da venda a partir das linhas da tela. Os erros usam o mesmo caminho da API ("itens.1.quantidade"), para a
 * tela mostrar no lugar certo o que veio dela ou do servidor.
 */
export function itensDaVenda(linhas: readonly LinhaDaVenda[]): {
  itens: ItemDaVendaEntrada[];
  erros: Record<string, string>;
} {
  const erros: Record<string, string> = {};
  const itens = linhas.map((linha, indice) => {
    const caminho = `itens.${indice}`;
    if (!linha.produtoId) erros[`${caminho}.produtoId`] = 'Escolha o produto.';
    const quantidade = Number(linha.quantidade);
    if (!/^\d{1,3}$/.test(linha.quantidade.trim()) || quantidade < 1) {
      erros[`${caminho}.quantidade`] = 'Use um número inteiro de 1 a 999.';
    }
    const preco = lerValor(linha.preco.trim(), `${caminho}.precoUnitarioEmCentavos`, true, erros);
    const custo = lerValor(linha.custo.trim(), `${caminho}.custoUnitarioEmCentavos`, false, erros);
    return {
      produtoId: linha.produtoId,
      quantidade,
      precoUnitarioEmCentavos: preco ?? 0,
      custoUnitarioEmCentavos: custo,
    };
  });
  if (linhas.length === 0) erros['itens'] = 'Inclua ao menos um item.';
  return { itens, erros };
}

/** Total da venda enquanto a pessoa digita; linhas incompletas contam zero. */
export function totalDasLinhas(linhas: readonly LinhaDaVenda[]): number {
  return linhas.reduce((soma, linha) => {
    const quantidade = /^\d{1,3}$/.test(linha.quantidade.trim()) ? Number(linha.quantidade) : 0;
    return soma + quantidade * (lerReaisDigitados(linha.preco) ?? 0);
  }, 0);
}

/** Linhas para "Registrar de novo": os itens da venda cancelada, com os valores dela. */
export function linhasDaVenda(venda: Pick<Venda, 'itens'>): LinhaDaVenda[] {
  return venda.itens.map((item) => ({
    produtoId: item.produtoId,
    quantidade: String(item.quantidade),
    preco: valorParaCampo(item.precoUnitarioEmCentavos),
    custo: valorParaCampo(item.custoUnitarioEmCentavos),
  }));
}

/** Classe do chip de cada situação (cancelada em neutro, a receber em alerta). */
export const CHIP_DA_SITUACAO: Readonly<Record<SituacaoDaVenda, 'chipAlerta' | 'chipSucesso' | 'chipNeutro'>> = {
  a_receber: 'chipAlerta',
  recebida: 'chipSucesso',
  cancelada: 'chipNeutro',
};

/** Lucro da venda (total - custo), ou `null` se algum item está sem custo. */
export function lucroDaVenda(venda: Pick<Venda, 'totalEmCentavos' | 'custoEmCentavos'>): number | null {
  return venda.custoEmCentavos === null ? null : venda.totalEmCentavos - venda.custoEmCentavos;
}

/** Dados do recebimento: o dia e o valor em reais (o valor inválido já vem apontado no campo). */
export function dadosDoRecebimento(dados: FormData): {
  recebimento: RegistrarRecebimento;
  erros: Record<string, string>;
} {
  const erros: Record<string, string> = {};
  const valorEmCentavos = lerValor(texto(dados, 'valor'), 'valorEmCentavos', true, erros);
  return { recebimento: { data: texto(dados, 'data'), valorEmCentavos: valorEmCentavos ?? 0 }, erros };
}

/** O cancelamento pede o dia do estorno quando há dinheiro recebido e o motivo devolve esse dinheiro. */
export function pedeDataDoEstorno(motivo: string, recebidoEmCentavos: number): boolean {
  return recebidoEmCentavos > 0 && (MOTIVOS_COM_ESTORNO as readonly string[]).includes(motivo);
}

/** Dados do cancelamento; o dia do estorno só vai quando é pedido. */
export function dadosDoCancelamento(dados: FormData, recebidoEmCentavos: number): CancelarVenda {
  const motivo = texto(dados, 'motivo') as MotivoDeCancelamento;
  const dataDoEstorno = texto(dados, 'dataDoEstorno');
  return pedeDataDoEstorno(motivo, recebidoEmCentavos) ? { motivo, dataDoEstorno } : { motivo };
}
