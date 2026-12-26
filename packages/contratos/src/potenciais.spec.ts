import { describe, expect, it } from 'vitest';
import { hojeNoFuso } from './comum.js';
import {
  atualizarPotencialSchema,
  converterPotencialSchema,
  criarPotencialSchema,
  listarPotenciaisQuerySchema,
  registrarContatoSchema,
} from './potenciais.js';

describe('criarPotencialSchema', () => {
  it('normaliza e começa em "novo contato"', () => {
    expect(
      criarPotencialSchema.parse({
        nome: '  Bruna ',
        telefone: '(11) 97777-6666',
        email: 'Bruna@Exemplo.test',
        proximaAcao: ' Agendar apresentação ',
        proximoContatoEm: '2026-12-10',
        maioridadeConfirmada: true,
      }),
    ).toEqual({
      nome: 'Bruna',
      telefone: '11977776666',
      email: 'bruna@exemplo.test',
      proximaAcao: 'Agendar apresentação',
      proximoContatoEm: '2026-12-10',
      etapa: 'novo_contato',
      maioridadeConfirmada: true,
    });
  });

  it('não cria potencial já em "início" nem com consultora vinculada (isso é a conversão)', () => {
    const base = { nome: 'Bruna', maioridadeConfirmada: true };
    expect(criarPotencialSchema.safeParse({ ...base, etapa: 'inicio' }).success).toBe(false);
    expect(criarPotencialSchema.safeParse({ ...base, etapa: 'arquivado' }).success).toBe(false);
    expect(criarPotencialSchema.safeParse({ ...base, consultoraId: crypto.randomUUID() }).success).toBe(false);
  });

  it('exige a confirmação de maioridade, sem data de nascimento nem autoria vinda do corpo', () => {
    const semConfirmacao = criarPotencialSchema.safeParse({ nome: 'Bruna' });
    expect(semConfirmacao.success).toBe(false);
    expect(semConfirmacao.error?.issues.map((i) => i.path[0])).toContain('maioridadeConfirmada');
    expect(semConfirmacao.error?.issues.find((i) => i.path[0] === 'maioridadeConfirmada')?.message).toBe(
      'Confirme que a pessoa tem 18 anos ou mais.',
    );
    expect(criarPotencialSchema.safeParse({ nome: 'Bruna', maioridadeConfirmada: false }).success).toBe(false);
    expect(criarPotencialSchema.safeParse({ nome: 'Bruna', maioridadeConfirmada: 'on' }).success).toBe(false);
    expect(criarPotencialSchema.safeParse({ nome: 'Bruna', maioridadeConfirmada: true }).success).toBe(true);
    const comAutoria = { nome: 'Bruna', maioridadeConfirmada: true, maioridadeConfirmadaPor: crypto.randomUUID() };
    expect(criarPotencialSchema.safeParse(comAutoria).success).toBe(false);
    const comNascimento = { nome: 'Bruna', maioridadeConfirmada: true, dataNascimento: '2000-01-01' };
    expect(criarPotencialSchema.safeParse(comNascimento).success).toBe(false);
  });
});

describe('atualizarPotencialSchema', () => {
  it('aceita arquivar e reabrir, mas não "início"', () => {
    expect(atualizarPotencialSchema.parse({ etapa: 'arquivado' })).toEqual({ etapa: 'arquivado' });
    expect(atualizarPotencialSchema.parse({ etapa: 'follow_up' })).toEqual({ etapa: 'follow_up' });
    expect(atualizarPotencialSchema.safeParse({ etapa: 'inicio' }).success).toBe(false);
    expect(atualizarPotencialSchema.safeParse({}).success).toBe(false);
  });

  it('não aceita a confirmação de maioridade: ela só existe no cadastro', () => {
    expect(atualizarPotencialSchema.safeParse({ maioridadeConfirmada: true }).success).toBe(false);
    expect(atualizarPotencialSchema.safeParse({ nome: 'Bruna', maioridadeConfirmada: true }).success).toBe(false);
  });

  it('campos vazios do formulário viram null (apagar)', () => {
    expect(atualizarPotencialSchema.parse({ telefone: '', email: '', proximaAcao: '  ' })).toEqual({
      telefone: null,
      email: null,
      proximaAcao: null,
    });
  });
});

describe('registrarContatoSchema', () => {
  it('exige o canal e recusa etapa "início" e campos desconhecidos', () => {
    expect(registrarContatoSchema.safeParse({}).success).toBe(false);
    expect(registrarContatoSchema.parse({ canal: 'whatsapp', interesse: 'alto' })).toEqual({
      canal: 'whatsapp',
      interesse: 'alto',
    });
    expect(registrarContatoSchema.safeParse({ canal: 'whatsapp', etapa: 'inicio' }).success).toBe(false);
    expect(registrarContatoSchema.safeParse({ canal: 'whatsapp', registradaPor: 'x' }).success).toBe(false);
  });
});

describe('converterPotencialSchema', () => {
  it('cria (com código MK normalizado) ou vincula, nunca os dois', () => {
    expect(converterPotencialSchema.parse({ modo: 'criar', codigoMk: 'br123' })).toEqual({
      modo: 'criar',
      codigoMk: 'BR123',
    });
    const consultoraId = crypto.randomUUID();
    expect(converterPotencialSchema.parse({ modo: 'vincular', consultoraId })).toEqual({
      modo: 'vincular',
      consultoraId,
    });
    expect(converterPotencialSchema.safeParse({ modo: 'vincular' }).success).toBe(false);
    expect(converterPotencialSchema.safeParse({ modo: 'criar', consultoraId }).success).toBe(false);
    expect(converterPotencialSchema.safeParse({ modo: 'outro' }).success).toBe(false);
  });
});

describe('listarPotenciaisQuerySchema', () => {
  it('ordena pelas colunas da tabela: nome, etapa ou retorno (próximo contato)', () => {
    expect(listarPotenciaisQuerySchema.parse({ ordenarPor: 'proximoContatoEm' }).ordenarPor).toBe('proximoContatoEm');
    expect(listarPotenciaisQuerySchema.safeParse({ ordenarPor: 'ultimoContatoEm' }).success).toBe(false);
    expect(listarPotenciaisQuerySchema.safeParse({ ordenarPor: 'telefone' }).success).toBe(false);
  });

  it('padrão: funil em andamento; "atrasados" vem da URL como texto', () => {
    expect(listarPotenciaisQuerySchema.parse({})).toMatchObject({ etapa: 'em_andamento', pagina: 1 });
    expect(listarPotenciaisQuerySchema.parse({ atrasados: 'true' }).atrasados).toBe(true);
    expect(listarPotenciaisQuerySchema.safeParse({ etapa: 'qualquer' }).success).toBe(false);
  });
});

describe('hojeNoFuso', () => {
  it('usa o dia de São Paulo, não o do servidor (UTC já virou o dia às 21h de lá)', () => {
    expect(hojeNoFuso(new Date('2026-12-02T23:30:00Z'))).toBe('2026-12-02');
    expect(hojeNoFuso(new Date('2026-12-03T02:59:00Z'))).toBe('2026-12-02');
    expect(hojeNoFuso(new Date('2026-12-03T03:00:00Z'))).toBe('2026-12-03');
  });
});
