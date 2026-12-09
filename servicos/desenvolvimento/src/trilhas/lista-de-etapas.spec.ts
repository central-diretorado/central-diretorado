import { describe, expect, it } from 'vitest';
import { alterarEtapa, moverEtapa, removerEtapa } from './lista-de-etapas.js';

const lista = () => [
  { id: 'a', tema: 'A' },
  { id: 'b', tema: 'B' },
  { id: 'c', tema: 'C' },
];
const ids = (etapas: { id: string }[] | undefined) => etapas?.map((etapa) => etapa.id).join('');

describe('alterarEtapa', () => {
  it('troca a etapa pelo ID, na mesma posição, sem mudar a lista original', () => {
    const original = lista();
    const alterada = alterarEtapa(original, 'b', (etapa) => ({ ...etapa, tema: 'Nova' }));
    expect(alterada?.map((etapa) => etapa.tema)).toEqual(['A', 'Nova', 'C']);
    expect(original[1]?.tema).toBe('B');
    expect(alterarEtapa(original, 'x', (etapa) => etapa)).toBeUndefined();
  });
});

describe('moverEtapa', () => {
  it('leva a etapa para a posição pedida, e posição além do fim vira a última', () => {
    expect(ids(moverEtapa(lista(), 'c', 1))).toBe('cab');
    expect(ids(moverEtapa(lista(), 'a', 2))).toBe('bac');
    expect(ids(moverEtapa(lista(), 'a', 3))).toBe('bca');
    expect(ids(moverEtapa(lista(), 'a', 60))).toBe('bca');
    expect(ids(moverEtapa(lista(), 'b', 2))).toBe('abc');
    expect(moverEtapa(lista(), 'x', 1)).toBeUndefined();
  });
});

describe('removerEtapa', () => {
  it('tira a etapa pelo ID', () => {
    expect(ids(removerEtapa(lista(), 'b'))).toBe('ac');
    expect(removerEtapa(lista(), 'x')).toBeUndefined();
  });
});
