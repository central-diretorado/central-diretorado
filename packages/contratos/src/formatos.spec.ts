import { afterEach, describe, expect, it, vi } from 'vitest';
import { hojeNoFuso } from './comum.js';
import {
  formatarDia,
  formatarReais,
  formatarTelefone,
  lerDiaDigitado,
  lerReaisDigitados,
  linkDeLigacao,
  linkDoWhatsApp,
  mascararData,
  mascararTelefone,
  mascararTelefoneColado,
  mascararTelefoneNoCampo,
  somarDias,
} from './formatos.js';
import { telefoneSchema } from './consultoras.js';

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

describe('telefone', () => {
  it('mascara enquanto a pessoa digita: (11) 91234-5678 com 11 dígitos e (11) 1234-5678 com 10', () => {
    const digitado = '11912345678';
    const passos = Array.from({ length: digitado.length }, (_, i) => mascararTelefone(digitado.slice(0, i + 1)));
    expect(passos).toEqual([
      '(1',
      '(11',
      '(11) 9',
      '(11) 91',
      '(11) 912',
      '(11) 9123',
      '(11) 9123-4',
      '(11) 9123-45',
      '(11) 9123-456',
      '(11) 9123-4567',
      '(11) 91234-5678',
    ]);
    expect(mascararTelefone('1134567890')).toBe('(11) 3456-7890');
  });

  it('ignora o que não é dígito, tira o +55 e devolve vazio sem dígitos', () => {
    expect(mascararTelefone('(11) 9.1234 5678')).toBe('(11) 91234-5678');
    expect(mascararTelefone('+55 11 91234-5678')).toBe('(11) 91234-5678');
    expect(mascararTelefone('1191234567899999999')).toBe('119123456789999');
    expect(mascararTelefone('abc')).toBe('');
    expect(mascararTelefone('')).toBe('');
  });

  it('digitando, nenhum dígito sai: com mais de 11, o campo mostra os dígitos crus e o schema recusa', () => {
    // Como o campo faz: cada tecla é somada ao valor já mascarado. O "+" não é dígito e some no primeiro toque.
    const digitar = (teclas: string, inicio = '') =>
      teclas.split('').reduce((valor, tecla) => mascararTelefoneNoCampo(valor, valor + tecla), inicio);
    // DDD 55 (RS) com um dígito a mais: não vira "(99) 1234-5678".
    const comUmAMais = digitar('8', mascararTelefone('55991234567'));
    expect(comUmAMais).toBe('559912345678');
    expect(telefoneSchema.safeParse(comUmAMais).success).toBe(false);
    expect(digitar('5511912345678')).toBe('5511912345678');
    expect(digitar('+55 11 91234-5678')).toBe('5511912345678');
    expect(telefoneSchema.safeParse(digitar('5511912345678')).success).toBe(false);
    expect(digitar('11912345678')).toBe('(11) 91234-5678');
    expect(digitar('1134567890')).toBe('(11) 3456-7890');
  });

  it('colado inteiro, o código do país sai, com ou sem "+": 12 ou 13 dígitos começando por 55', () => {
    expect(mascararTelefoneColado('5511912345678')).toBe('(11) 91234-5678');
    expect(mascararTelefoneColado('+55 11 91234-5678')).toBe('(11) 91234-5678');
    expect(mascararTelefoneColado('55 11 91234-5678')).toBe('(11) 91234-5678');
    expect(mascararTelefoneColado('551134567890')).toBe('(11) 3456-7890');
    // DDD 55 (RS): com 11 dígitos é o próprio número; com o código do país, sai só um 55.
    expect(mascararTelefoneColado('55991234567')).toBe('(55) 99123-4567');
    expect(mascararTelefoneColado('5555991234567')).toBe('(55) 99123-4567');
    expect(mascararTelefoneColado('11912345678')).toBe('(11) 91234-5678');
    // Fora da regra, mais de 11 dígitos não são cortados: ficam crus para o schema recusar.
    expect(mascararTelefoneColado('119123456789')).toBe('119123456789');
    expect(mascararTelefoneColado('55119123456789')).toBe('55119123456789');
  });

  it('no campo sem evento de colagem (app), só o valor que chega inteiro num campo vazio conta como colado', () => {
    expect(mascararTelefoneNoCampo('', '5511912345678')).toBe('(11) 91234-5678');
    expect(mascararTelefoneNoCampo('', '+55 11 91234-5678')).toBe('(11) 91234-5678');
    expect(mascararTelefoneNoCampo('', '55991234567')).toBe('(55) 99123-4567');
    // Uma tecla de cada vez, mesmo no campo vazio, é digitação.
    expect(mascararTelefoneNoCampo('', '5')).toBe('(5');
    // Com o campo preenchido, o que muda é tratado como digitação: nada sai.
    expect(mascararTelefoneNoCampo('(55) 99123-4567', '(55) 99123-45678')).toBe('559912345678');
  });

  it('o backspace apaga o dígito: a máscara não deixa separador pendurado no fim', () => {
    // Apagar o último dígito de "(11) 9" deixa "(11) ", que volta a "(11".
    expect(mascararTelefone('(11) ')).toBe('(11');
    // Apagar o último dígito de "(11) 9123-4" deixa "(11) 9123-", que volta a "(11) 9123".
    expect(mascararTelefone('(11) 9123-')).toBe('(11) 9123');
  });

  it('mostra o telefone guardado com a máscara; fora de 10 ou 11 dígitos, mostra como está', () => {
    expect(formatarTelefone('11912345678')).toBe('(11) 91234-5678');
    expect(formatarTelefone('1134567890')).toBe('(11) 3456-7890');
    expect(formatarTelefone('+5511912345678')).toBe('+5511912345678');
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

describe('dinheiro', () => {
  it('formata centavos em reais, com milhar e sinal', () => {
    expect(formatarReais(0)).toBe('R$ 0,00');
    expect(formatarReais(5)).toBe('R$ 0,05');
    expect(formatarReais(1250)).toBe('R$ 12,50');
    expect(formatarReais(123456)).toBe('R$ 1.234,56');
    expect(formatarReais(100_000_000)).toBe('R$ 1.000.000,00');
    expect(formatarReais(-1250)).toBe('-R$ 12,50');
    expect(formatarReais(null)).toBe('—');
  });

  it('lê o valor digitado em reais e recusa o que não é valor', () => {
    expect(lerReaisDigitados('12')).toBe(1200);
    expect(lerReaisDigitados('12,5')).toBe(1250);
    expect(lerReaisDigitados(' 12,50 ')).toBe(1250);
    expect(lerReaisDigitados('1.234,56')).toBe(123456);
    expect(lerReaisDigitados('R$ 0,99')).toBe(99);
    expect(lerReaisDigitados('1234,56')).toBe(123456);
    expect(lerReaisDigitados('')).toBeNull();
    expect(lerReaisDigitados('12,345')).toBeNull();
    expect(lerReaisDigitados('12.50')).toBeNull();
    expect(lerReaisDigitados('1,2,3')).toBeNull();
    expect(lerReaisDigitados('-5')).toBeNull();
    expect(lerReaisDigitados('abc')).toBeNull();
  });

  it('ida e volta: o que se formata, se lê igual', () => {
    for (const centavos of [0, 1, 99, 100, 1250, 123456, 100_000_000]) {
      expect(lerReaisDigitados(formatarReais(centavos))).toBe(centavos);
    }
  });
});
