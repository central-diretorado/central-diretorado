import { describe, expect, it } from 'vitest';
import { ariaSortDa, aplicarOrdenacao, lerOrdenacao, linkDeOrdenacao } from './ordenacao';

const COLUNAS = ['nome', 'prazo'] as const;
/** A ordem de sempre da lista de exemplo, dita como a coluna do cabeçalho que ela segue. */
const PADRAO = { ordenarPor: 'nome', sentido: 'crescente' } as const;

describe('lerOrdenacao', () => {
  it('lê a coluna e o sentido da URL', () => {
    expect(lerOrdenacao({ ordenarPor: 'prazo', sentido: 'decrescente' }, COLUNAS, PADRAO)).toEqual({
      ordenarPor: 'prazo',
      sentido: 'decrescente',
    });
    expect(lerOrdenacao({ ordenarPor: 'prazo' }, COLUNAS, PADRAO)).toEqual({
      ordenarPor: 'prazo',
      sentido: 'crescente',
    });
  });

  it('sem ordenação na URL vale a ordem de sempre, já marcada no cabeçalho: o primeiro clique nela inverte', () => {
    const semNada = lerOrdenacao({}, COLUNAS, PADRAO);
    expect(semNada).toEqual(PADRAO);
    expect(ariaSortDa('nome', semNada)).toBe('ascending');
    expect(linkDeOrdenacao('/consultoras', new URLSearchParams(), 'nome', semNada)).toBe(
      '/consultoras?ordenarPor=nome&sentido=decrescente',
    );
    // Lista que já vem decrescente (vendas, pela data): o primeiro clique a deixa crescente.
    const vendas = lerOrdenacao({}, ['data'] as const, { ordenarPor: 'data', sentido: 'decrescente' });
    expect(linkDeOrdenacao('/vendas', new URLSearchParams(), 'data', vendas)).toBe(
      '/vendas?ordenarPor=data&sentido=crescente',
    );
  });

  it('URL adulterada (coluna de fora, sentido estranho, valor repetido) fica na ordem de sempre, sem erro', () => {
    expect(lerOrdenacao({ ordenarPor: 'senha' }, COLUNAS, PADRAO)).toEqual(PADRAO);
    expect(lerOrdenacao({ ordenarPor: 'prazo', sentido: 'desc' }, COLUNAS, PADRAO)).toEqual(PADRAO);
    expect(lerOrdenacao({ ordenarPor: ['nome', 'prazo'] }, COLUNAS, PADRAO)).toEqual(PADRAO);
  });
});

describe('aplicarOrdenacao', () => {
  it('só põe na consulta à API o que a tela leu; sem coluna, a consulta não muda', () => {
    const consulta = new URLSearchParams({ pagina: '1' });
    aplicarOrdenacao(consulta, { ordenarPor: 'prazo', sentido: 'decrescente' });
    expect(consulta.toString()).toBe('pagina=1&ordenarPor=prazo&sentido=decrescente');

    const semColuna = new URLSearchParams({ pagina: '1' });
    aplicarOrdenacao(semColuna, { sentido: 'crescente' });
    expect(semColuna.toString()).toBe('pagina=1');
  });
});

describe('linkDeOrdenacao', () => {
  const consulta = new URLSearchParams({ situacao: 'ativas', pagina: '3', tamanhoPagina: '20', status: 'A1' });

  it('coluna nova começa crescente, volta à página 1 e mantém os filtros', () => {
    expect(linkDeOrdenacao('/consultoras', consulta, 'nome', { sentido: 'crescente' })).toBe(
      '/consultoras?situacao=ativas&status=A1&ordenarPor=nome&sentido=crescente',
    );
  });

  it('clicar de novo na coluna ativa inverte o sentido', () => {
    expect(linkDeOrdenacao('/consultoras', consulta, 'nome', { ordenarPor: 'nome', sentido: 'crescente' })).toBe(
      '/consultoras?situacao=ativas&status=A1&ordenarPor=nome&sentido=decrescente',
    );
    expect(linkDeOrdenacao('/consultoras', consulta, 'nome', { ordenarPor: 'nome', sentido: 'decrescente' })).toBe(
      '/consultoras?situacao=ativas&status=A1&ordenarPor=nome&sentido=crescente',
    );
  });
});

describe('ariaSortDa', () => {
  it('marca só a coluna ordenada, para o leitor de tela', () => {
    expect(ariaSortDa('nome', { ordenarPor: 'nome', sentido: 'crescente' })).toBe('ascending');
    expect(ariaSortDa('nome', { ordenarPor: 'nome', sentido: 'decrescente' })).toBe('descending');
    expect(ariaSortDa('prazo', { ordenarPor: 'nome', sentido: 'crescente' })).toBeUndefined();
    expect(ariaSortDa('nome', { sentido: 'crescente' })).toBeUndefined();
  });
});
