import { describe, expect, it } from 'vitest';
import {
  atualizarPlanoSchema,
  atualizarTrilhaSchema,
  criarPlanoSchema,
  criarTrilhaSchema,
  etapaSchema,
  linkDaEtapaSchema,
  listarPlanosQuerySchema,
  MAXIMO_DE_ETAPAS,
  moverEtapaSchema,
  progressoDoPlano,
  registrarEtapaDoPlanoSchema,
} from './trilhas.js';

const ID = '0190a7c4-0000-7000-8000-000000000001';
const OUTRO_ID = '0190a7c4-0000-7000-8000-000000000002';

describe('linkDaEtapaSchema', () => {
  it('aceita https com domínio e transforma vazio em null', () => {
    expect(linkDaEtapaSchema.parse('https://exemplo.com.br/aula?x=1#y')).toBe('https://exemplo.com.br/aula?x=1#y');
    expect(linkDaEtapaSchema.parse('  https://exemplo.com  ')).toBe('https://exemplo.com');
    expect(linkDaEtapaSchema.parse('')).toBeNull();
    expect(linkDaEtapaSchema.parse(null)).toBeNull();
    expect(linkDaEtapaSchema.parse(undefined)).toBeUndefined();
  });

  it('recusa o que não é https com domínio, usuário e senha no endereço e link longo demais', () => {
    for (const link of [
      'http://exemplo.com',
      'javascript:alert(1)',
      'data:text/html,oi',
      'ftp://exemplo.com',
      'https://localhost/aula',
      'https://192.168.0.1/aula',
      'https://usuario:senha@exemplo.com',
      'exemplo.com',
      `https://exemplo.com/${'a'.repeat(500)}`,
    ]) {
      expect(linkDaEtapaSchema.safeParse(link).success, link).toBe(false);
    }
  });
});

describe('etapaSchema', () => {
  it('exige o tema, apara os textos e recusa campos a mais (o ID é do servidor)', () => {
    expect(etapaSchema.parse({ tema: ' Dia 1 ', conteudo: '', tarefa: 'Ligar para 3 clientes' })).toEqual({
      tema: 'Dia 1',
      conteudo: null,
      tarefa: 'Ligar para 3 clientes',
    });
    expect(etapaSchema.safeParse({ tema: 'x' }).success).toBe(false);
    expect(etapaSchema.safeParse({ tema: 'Dia 1', id: ID }).success).toBe(false);
  });
});

describe('moverEtapaSchema', () => {
  it('aceita posições de 1 ao máximo de etapas', () => {
    expect(moverEtapaSchema.safeParse({ posicao: 1 }).success).toBe(true);
    expect(moverEtapaSchema.safeParse({ posicao: MAXIMO_DE_ETAPAS }).success).toBe(true);
    for (const posicao of [0, MAXIMO_DE_ETAPAS + 1, 1.5, '2']) {
      expect(moverEtapaSchema.safeParse({ posicao }).success, String(posicao)).toBe(false);
    }
  });
});

describe('trilha', () => {
  it('cria com nome e descrição opcional; atualizar exige ao menos um campo', () => {
    expect(criarTrilhaSchema.parse({ nome: ' Primeiros 30 dias ' })).toEqual({ nome: 'Primeiros 30 dias' });
    expect(criarTrilhaSchema.safeParse({ nome: 'a' }).success).toBe(false);
    expect(atualizarTrilhaSchema.safeParse({}).success).toBe(false);
    expect(atualizarTrilhaSchema.parse({ descricao: '' })).toEqual({ descricao: null });
  });
});

describe('plano individual', () => {
  it('cria a partir de uma trilha; o prazo não pode ser antes do início', () => {
    expect(criarPlanoSchema.parse({ consultoraId: ID, trilhaId: OUTRO_ID })).toEqual({
      consultoraId: ID,
      trilhaId: OUTRO_ID,
    });
    expect(
      criarPlanoSchema.safeParse({ consultoraId: ID, trilhaId: OUTRO_ID, inicio: '2026-12-08', prazo: '2026-12-08' })
        .success,
    ).toBe(true);
    const prazoAntes = criarPlanoSchema.safeParse({
      consultoraId: ID,
      trilhaId: OUTRO_ID,
      inicio: '2026-12-08',
      prazo: '2026-12-07',
    });
    expect(prazoAntes.success).toBe(false);
    expect(prazoAntes.error?.issues[0]?.path).toEqual(['prazo']);
    expect(criarPlanoSchema.safeParse({ consultoraId: 'x', trilhaId: OUTRO_ID }).success).toBe(false);
  });

  it('atualizar exige ao menos um campo e confere o prazo quando os dois vêm juntos', () => {
    expect(atualizarPlanoSchema.safeParse({}).success).toBe(false);
    expect(atualizarPlanoSchema.parse({ prazo: null })).toEqual({ prazo: null });
    expect(atualizarPlanoSchema.safeParse({ inicio: '2026-12-08', prazo: '2026-01-01' }).success).toBe(false);
  });

  it('lista por consultora ou trilha, só os em andamento por padrão', () => {
    expect(listarPlanosQuerySchema.parse({})).toEqual({ situacao: 'ativos' });
    expect(listarPlanosQuerySchema.safeParse({ consultoraId: 'x' }).success).toBe(false);
  });

  it('registra assistido e executado com datas válidas', () => {
    expect(registrarEtapaDoPlanoSchema.parse({ assistidoEm: '2026-12-01' })).toEqual({ assistidoEm: '2026-12-01' });
    expect(registrarEtapaDoPlanoSchema.safeParse({ executadoEm: '2026-02-30' }).success).toBe(false);
    expect(registrarEtapaDoPlanoSchema.safeParse({ feito: true }).success).toBe(false);
  });

  it('conta as etapas assistidas e executadas', () => {
    const etapa = { id: ID, tema: 'Dia', conteudo: null, tarefa: null, link: null, observacoes: null };
    expect(
      progressoDoPlano({
        etapas: [
          { ...etapa, assistidoEm: '2026-12-01', executadoEm: '2026-12-02' },
          { ...etapa, assistidoEm: '2026-12-03', executadoEm: null },
          { ...etapa, assistidoEm: null, executadoEm: null },
        ],
      }),
    ).toEqual({ total: 3, assistidas: 2, executadas: 1 });
  });
});
