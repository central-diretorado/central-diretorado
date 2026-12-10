import { describe, expect, it } from 'vitest';
import {
  dadosDoCancelamento,
  dadosDoFormularioDeProduto,
  dadosDoRecebimento,
  itensDaVenda,
  linhasDaVenda,
  lucroDaVenda,
  totalDasLinhas,
  valorParaCampo,
} from './vendas';

const ID = '01a25ff0-7504-7b69-9450-c720d2cea021';

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

describe('produto', () => {
  it('lê preço e custo em reais; custo vazio vira nulo', () => {
    expect(dadosDoFormularioDeProduto(formulario({ nome: ' Batom ', preco: '49,90', custo: '' }))).toEqual({
      produto: { nome: 'Batom', precoEmCentavos: 4990, custoEmCentavos: null },
      erros: {},
    });
  });

  it('aponta valor faltando ou inválido no campo da API', () => {
    expect(dadosDoFormularioDeProduto(formulario({ nome: 'Batom', preco: '', custo: '12.5' })).erros).toEqual({
      precoEmCentavos: 'Informe o valor.',
      custoEmCentavos: 'Use um valor como 12,50.',
    });
  });
});

describe('itens da venda', () => {
  it('converte as linhas em itens com centavos', () => {
    expect(itensDaVenda([{ produtoId: ID, quantidade: '2', preco: '49,90', custo: '25' }])).toEqual({
      itens: [{ produtoId: ID, quantidade: 2, precoUnitarioEmCentavos: 4990, custoUnitarioEmCentavos: 2500 }],
      erros: {},
    });
  });

  it('aponta o erro na linha e no campo, com o caminho da API', () => {
    const { erros } = itensDaVenda([
      { produtoId: ID, quantidade: '1', preco: '10', custo: '' },
      { produtoId: '', quantidade: '0', preco: 'abc', custo: '' },
    ]);
    expect(erros).toEqual({
      'itens.1.produtoId': 'Escolha o produto.',
      'itens.1.quantidade': 'Use um número inteiro de 1 a 999.',
      'itens.1.precoUnitarioEmCentavos': 'Use um valor como 12,50.',
    });
    expect(itensDaVenda([]).erros).toEqual({ itens: 'Inclua ao menos um item.' });
  });

  it('soma o total enquanto se digita e refaz as linhas de uma venda cancelada', () => {
    expect(
      totalDasLinhas([
        { produtoId: ID, quantidade: '2', preco: '49,90', custo: '' },
        { produtoId: ID, quantidade: 'x', preco: '10', custo: '' },
      ]),
    ).toBe(9980);
    expect(
      linhasDaVenda({
        itens: [
          {
            id: ID,
            produtoId: ID,
            nomeDoProduto: 'Batom',
            quantidade: 3,
            precoUnitarioEmCentavos: 123456,
            custoUnitarioEmCentavos: null,
            totalEmCentavos: 370368,
          },
        ],
      }),
    ).toEqual([{ produtoId: ID, quantidade: '3', preco: '1.234,56', custo: '' }]);
  });
});

describe('valores', () => {
  it('preenche o campo sem o "R$" e calcula o lucro só com o custo completo', () => {
    expect(valorParaCampo(4990)).toBe('49,90');
    expect(valorParaCampo(null)).toBe('');
    expect(lucroDaVenda({ totalEmCentavos: 9980, custoEmCentavos: 5000 })).toBe(4980);
    expect(lucroDaVenda({ totalEmCentavos: 9980, custoEmCentavos: null })).toBeNull();
  });
});

describe('recebimento e cancelamento', () => {
  it('lê o recebimento em reais e aponta o valor inválido', () => {
    expect(dadosDoRecebimento(formulario({ data: '2026-12-10', valor: '12,50' }))).toEqual({
      recebimento: { data: '2026-12-10', valorEmCentavos: 1250 },
      erros: {},
    });
    expect(dadosDoRecebimento(formulario({ data: '2026-12-10', valor: 'doze' })).erros).toEqual({
      valorEmCentavos: 'Use um valor como 12,50.',
    });
  });

  it('pede o dia do estorno só na devolução e na desistência com dinheiro recebido', () => {
    const campos = { motivo: 'devolucao', dataDoEstorno: '2026-12-10' };
    expect(dadosDoCancelamento(formulario(campos), 1000)).toEqual(campos);
    expect(dadosDoCancelamento(formulario(campos), 0)).toEqual({ motivo: 'devolucao' });
    expect(dadosDoCancelamento(formulario({ ...campos, motivo: 'erro_de_lancamento' }), 1000)).toEqual({
      motivo: 'erro_de_lancamento',
    });
  });
});
