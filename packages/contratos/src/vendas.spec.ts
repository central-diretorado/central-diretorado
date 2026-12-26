import { describe, expect, it } from 'vitest';
import {
  ITENS_MAXIMOS_POR_VENDA,
  MOTIVOS_COM_ESTORNO,
  MOTIVOS_DE_CANCELAMENTO,
  ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO,
  VALOR_MAXIMO_EM_CENTAVOS,
  atualizarProdutoSchema,
  cancelarVendaSchema,
  criarProdutoSchema,
  criarVendaSchema,
  listarProdutosQuerySchema,
  listarVendasQuerySchema,
  registrarRecebimentoSchema,
  totalDoItem,
} from './vendas.js';

const ID = '01a25ff0-7504-7b69-9450-c720d2cea021';
const item = { produtoId: ID, quantidade: 2, precoUnitarioEmCentavos: 4990, custoUnitarioEmCentavos: 2500 };
const venda = { clienteId: ID, data: '2026-12-10', itens: [item] };

/** Caminho de cada problema encontrado, como "itens.0.quantidade". */
function caminhosComErro(resultado: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return resultado.error?.issues.map((problema) => problema.path.map(String).join('.')) ?? [];
}

describe('produtos', () => {
  it('aceita nome, preço e custo em centavos; custo é opcional', () => {
    expect(criarProdutoSchema.parse({ nome: '  Batom Cremoso ', precoEmCentavos: 4990 })).toEqual({
      nome: 'Batom Cremoso',
      precoEmCentavos: 4990,
    });
    expect(criarProdutoSchema.parse({ nome: 'Batom', precoEmCentavos: 0, custoEmCentavos: null }).custoEmCentavos).toBe(
      null,
    );
  });

  it('recusa valor quebrado, negativo, acima do teto e nome em várias linhas', () => {
    expect(caminhosComErro(criarProdutoSchema.safeParse({ nome: 'Batom', precoEmCentavos: 49.9 }))).toEqual([
      'precoEmCentavos',
    ]);
    expect(caminhosComErro(criarProdutoSchema.safeParse({ nome: 'Batom', precoEmCentavos: -1 }))).toEqual([
      'precoEmCentavos',
    ]);
    expect(
      caminhosComErro(criarProdutoSchema.safeParse({ nome: 'Batom', precoEmCentavos: VALOR_MAXIMO_EM_CENTAVOS + 1 })),
    ).toEqual(['precoEmCentavos']);
    expect(caminhosComErro(criarProdutoSchema.safeParse({ nome: 'Batom\nRosa', precoEmCentavos: 1 }))).toEqual([
      'nome',
    ]);
    expect(criarProdutoSchema.safeParse({ nome: 'Batom', precoEmCentavos: 1, unidadeId: ID }).success).toBe(false);
  });

  it('a edição pede ao menos um campo', () => {
    expect(atualizarProdutoSchema.safeParse({}).success).toBe(false);
    expect(atualizarProdutoSchema.parse({ custoEmCentavos: null })).toEqual({ custoEmCentavos: null });
  });
});

describe('criarVendaSchema', () => {
  it('aceita a venda com itens e a substituição opcional', () => {
    expect(criarVendaSchema.parse(venda)).toEqual(venda);
    expect(criarVendaSchema.parse({ ...venda, substituiVendaId: ID }).substituiVendaId).toBe(ID);
  });

  it('exige ao menos um item e limita a quantidade de itens', () => {
    expect(caminhosComErro(criarVendaSchema.safeParse({ ...venda, itens: [] }))).toEqual(['itens']);
    const demais = Array.from({ length: ITENS_MAXIMOS_POR_VENDA + 1 }, () => item);
    expect(caminhosComErro(criarVendaSchema.safeParse({ ...venda, itens: demais }))).toEqual(['itens']);
  });

  it('aponta o campo do item com problema', () => {
    const resultado = criarVendaSchema.safeParse({
      ...venda,
      itens: [item, { ...item, quantidade: 0, custoUnitarioEmCentavos: undefined }],
    });
    expect(caminhosComErro(resultado).sort()).toEqual(['itens.1.custoUnitarioEmCentavos', 'itens.1.quantidade']);
  });

  it('recusa data inválida ou antes de 2000, campo desconhecido e unidade no corpo', () => {
    expect(caminhosComErro(criarVendaSchema.safeParse({ ...venda, data: '1999-12-31' }))).toEqual(['data']);
    expect(caminhosComErro(criarVendaSchema.safeParse({ ...venda, data: '2026-02-30' }))).toEqual(['data']);
    expect(criarVendaSchema.safeParse({ ...venda, unidadeId: ID }).success).toBe(false);
    expect(criarVendaSchema.safeParse({ ...venda, itens: [{ ...item, nomeDoProduto: 'Outro' }] }).success).toBe(false);
  });
});

describe('recebimento e cancelamento', () => {
  it('o recebimento tem valor maior que zero', () => {
    expect(registrarRecebimentoSchema.parse({ data: '2026-12-10', valorEmCentavos: 1 }).valorEmCentavos).toBe(1);
    expect(caminhosComErro(registrarRecebimentoSchema.safeParse({ data: '2026-12-10', valorEmCentavos: 0 }))).toEqual([
      'valorEmCentavos',
    ]);
  });

  it('o cancelamento tem motivo de lista fechada', () => {
    expect(cancelarVendaSchema.parse({ motivo: 'devolucao', dataDoEstorno: '2026-12-10' }).motivo).toBe('devolucao');
    expect(caminhosComErro(cancelarVendaSchema.safeParse({}))).toEqual(['motivo']);
    expect(caminhosComErro(cancelarVendaSchema.safeParse({ motivo: 'outro' }))).toEqual(['motivo']);
    for (const motivo of MOTIVOS_DE_CANCELAMENTO) {
      expect(ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO[motivo]).toBeTruthy();
    }
    expect(MOTIVOS_COM_ESTORNO).not.toContain('erro_de_lancamento');
  });

  it('a lista filtra por mês, cliente e situação', () => {
    expect(listarVendasQuerySchema.parse({})).toMatchObject({ situacao: 'todas', pagina: 1 });
    expect(listarVendasQuerySchema.parse({ mes: '2026-12', clienteId: ID, situacao: 'a_receber' })).toMatchObject({
      mes: '2026-12',
      clienteId: ID,
    });
    expect(listarVendasQuerySchema.safeParse({ mes: '2026-13' }).success).toBe(false);
  });

  it('total do item é quantidade vezes preço', () => {
    expect(totalDoItem(item)).toBe(9980);
  });
});

describe('ordenação das vendas e dos produtos', () => {
  it('vendas ordenam pelo dia da compra; produtos, por nome ou preço', () => {
    expect(listarVendasQuerySchema.parse({ ordenarPor: 'data', sentido: 'crescente' }).ordenarPor).toBe('data');
    expect(listarVendasQuerySchema.safeParse({ ordenarPor: 'totalEmCentavos' }).success).toBe(false);
    expect(listarProdutosQuerySchema.parse({ ordenarPor: 'precoEmCentavos' }).ordenarPor).toBe('precoEmCentavos');
    expect(listarProdutosQuerySchema.safeParse({ ordenarPor: 'custoEmCentavos' }).success).toBe(false);
  });
});
