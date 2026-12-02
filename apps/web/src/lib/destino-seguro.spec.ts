import { describe, expect, it } from 'vitest';
import { destinoSeguro } from './destino-seguro';

describe('destinoSeguro', () => {
  it('aceita caminhos internos', () => {
    expect(destinoSeguro('/consultoras')).toBe('/consultoras');
    expect(destinoSeguro('/consultoras?busca=ana')).toBe('/consultoras?busca=ana');
  });

  it.each([
    'https://site-falso.example',
    '//site-falso.example',
    '/\\site-falso.example',
    'javascript:alert(1)',
    '/%0d%0aSet-Cookie:x',
    '',
    null,
  ])('bloqueia destino perigoso ou vazio: %s', (destino) => {
    const resultado = destinoSeguro(destino);
    expect(resultado.startsWith('/')).toBe(true);
    expect(resultado.startsWith('//')).toBe(false);
    expect(resultado).not.toContain('site-falso');
  });
});
