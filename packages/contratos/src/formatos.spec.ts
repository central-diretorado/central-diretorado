import { afterEach, describe, expect, it, vi } from 'vitest';
import { hojeNoFuso } from './comum.js';
import { formatarDia, lerDiaDigitado, linkDeLigacao, linkDoWhatsApp, mascararData, somarDias } from './formatos.js';

describe('datas', () => {
  it('formata e lê datas no formato brasileiro, recusando dias que não existem', () => {
    expect(formatarDia('2026-12-02')).toBe('02/12/2026');
    expect(formatarDia(null)).toBe('—');
    expect(lerDiaDigitado(' 02/12/2026 ')).toBe('2026-12-02');
    expect(lerDiaDigitado('29/02/2028')).toBe('2028-02-29');
    expect(lerDiaDigitado('29/02/2026')).toBeNull();
    expect(lerDiaDigitado('31/04/2026')).toBeNull();
    expect(lerDiaDigitado('2/12/2026')).toBeNull();
    expect(lerDiaDigitado('2026-12-02')).toBeNull();
  });

  it('mascara a data enquanto a pessoa digita, ignorando o que não é dígito', () => {
    expect(mascararData('02')).toBe('02');
    expect(mascararData('0212')).toBe('02/12');
    expect(mascararData('02122026')).toBe('02/12/2026');
    expect(mascararData('02/12/2026999')).toBe('02/12/2026');
    expect(mascararData('ab0c2')).toBe('02');
  });

  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('links de contato', () => {
  it('WhatsApp: telefone brasileiro ganha o 55; com código do país, fica como está', () => {
    expect(linkDoWhatsApp('11977776666')).toBe('https://wa.me/5511977776666');
    expect(linkDoWhatsApp('1133334444')).toBe('https://wa.me/551133334444');
    expect(linkDoWhatsApp('+351912345678')).toBe('https://wa.me/351912345678');
    expect(linkDoWhatsApp('123')).toBeNull();
  });

  it('ligação: só telefone no formato do contrato', () => {
    expect(linkDeLigacao('11977776666')).toBe('tel:11977776666');
    expect(linkDeLigacao('+5511977776666')).toBe('tel:+5511977776666');
    expect(linkDeLigacao('javascript:alert(1)')).toBeNull();
  });
});

describe('hojeNoFuso sem Intl completo', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cai no UTC-3 de São Paulo quando o motor não formata com fuso (alguns aparelhos com Hermes)', () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new RangeError('timeZone não suportado');
    });
    expect(hojeNoFuso(new Date('2026-12-03T02:59:00Z'))).toBe('2026-12-02');
    expect(hojeNoFuso(new Date('2026-12-03T03:00:00Z'))).toBe('2026-12-03');
  });
});
