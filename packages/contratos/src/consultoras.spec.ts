import { describe, expect, it } from 'vitest';
import { atualizarConsultoraSchema, criarConsultoraSchema, listarConsultorasQuerySchema } from './consultoras.js';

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
});
