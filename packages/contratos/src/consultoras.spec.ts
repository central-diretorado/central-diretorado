import { describe, expect, it } from 'vitest';
import {
  atualizarConsultoraSchema,
  criarConsultoraSchema,
  listarConsultorasQuerySchema,
  MAXIMO_DE_STATUS_POR_LISTA,
  telefoneOpcionalSchema,
  telefoneSchema,
} from './consultoras.js';

describe('telefoneSchema', () => {
  it('guarda só os dígitos de um telefone com 10 ou 11 dígitos, com ou sem máscara', () => {
    expect(telefoneSchema.parse('(11) 91234-5678')).toBe('11912345678');
    expect(telefoneSchema.parse('(11) 3456-7890')).toBe('1134567890');
    expect(telefoneSchema.parse(' 11912345678 ')).toBe('11912345678');
    expect(telefoneOpcionalSchema.parse('')).toBeNull();
  });

  it('recusa menos de 10 ou mais de 11 dígitos, código do país e letras', () => {
    for (const valor of ['912345678', '119123456789', '+5511912345678', '5511912345678', '(11) 9123A-5678']) {
      expect(telefoneSchema.safeParse(valor).success).toBe(false);
    }
  });
});

describe('criarConsultoraSchema', () => {
  it('normaliza os campos (código e status em maiúsculas, telefone só com dígitos, e-mail em minúsculas)', () => {
    const resultado = criarConsultoraSchema.parse({
      nome: '  Beltrana  ',
      codigoMk: 'ab123',
      telefone: '(11) 98765-4321',
      email: 'Beltrana@Exemplo.COM',
      statusOficial: 'a3',
      observacoes: '',
    });
    expect(resultado).toEqual({
      nome: 'Beltrana',
      codigoMk: 'AB123',
      telefone: '11987654321',
      email: 'beltrana@exemplo.com',
      statusOficial: 'A3',
      observacoes: null,
    });
  });

  it('rejeita campos que o cliente não controla (proteção contra atribuição em massa)', () => {
    const resultado = criarConsultoraSchema.safeParse({
      nome: 'Fernanda',
      unidadeId: '0190a2b4-0000-7000-8000-000000000000',
    });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.code).toBe('unrecognized_keys');
  });

  it('rejeita textos fora dos limites e formatos inválidos', () => {
    expect(criarConsultoraSchema.safeParse({ nome: 'x' }).success).toBe(false);
    expect(criarConsultoraSchema.safeParse({ nome: 'a'.repeat(121) }).success).toBe(false);
    expect(criarConsultoraSchema.safeParse({ nome: 'Ana', codigoMk: "1'; drop table" }).success).toBe(false);
    expect(criarConsultoraSchema.safeParse({ nome: 'Ana', iniciadoraId: '123' }).success).toBe(false);
    expect(criarConsultoraSchema.safeParse({ nome: 'Ana', dataInicio: '31/12/2026' }).success).toBe(false);
  });
});

describe('atualizarConsultoraSchema', () => {
  it('exige ao menos um campo', () => {
    expect(atualizarConsultoraSchema.safeParse({}).success).toBe(false);
    expect(atualizarConsultoraSchema.safeParse({ nome: 'Janaína' }).success).toBe(true);
  });
});

describe('listarConsultorasQuerySchema', () => {
  it('aplica padrões e limita o tamanho da página', () => {
    expect(listarConsultorasQuerySchema.parse({})).toMatchObject({
      pagina: 1,
      tamanhoPagina: 20,
      situacao: 'ativas',
    });
    expect(listarConsultorasQuerySchema.safeParse({ tamanhoPagina: '500' }).success).toBe(false);
  });

  it('ordena pelas colunas da tabela: nome, código MK ou status', () => {
    expect(listarConsultorasQuerySchema.parse({ ordenarPor: 'statusOficial', sentido: 'decrescente' })).toMatchObject({
      ordenarPor: 'statusOficial',
      sentido: 'decrescente',
    });
    expect(listarConsultorasQuerySchema.safeParse({ ordenarPor: 'telefone' }).success).toBe(false);
    expect(listarConsultorasQuerySchema.safeParse({ ordenarPor: 'dataInicio' }).success).toBe(false);
  });

  it('filtra por um ou mais status separados por vírgula (as ativas: A1,A2,A3)', () => {
    expect(listarConsultorasQuerySchema.parse({ status: 'a3' }).status).toEqual(['A3']);
    expect(listarConsultorasQuerySchema.parse({ status: 'a1, A2,a3' }).status).toEqual(['A1', 'A2', 'A3']);
    expect(listarConsultorasQuerySchema.parse({ status: 'A_CONFIRMAR,P1' }).status).toEqual(['A_CONFIRMAR', 'P1']);
  });

  it('recusa status vazio, código inválido e lista longa demais', () => {
    expect(listarConsultorasQuerySchema.safeParse({ status: '' }).success).toBe(false);
    expect(listarConsultorasQuerySchema.safeParse({ status: 'A1,' }).success).toBe(false);
    expect(listarConsultorasQuerySchema.safeParse({ status: 'A-1' }).success).toBe(false);
    const muitos = Array.from({ length: MAXIMO_DE_STATUS_POR_LISTA + 1 }, (_, i) => `P${i}`).join(',');
    expect(listarConsultorasQuerySchema.safeParse({ status: muitos }).success).toBe(false);
  });
});
