/**
 * Nomes e opções das telas de tarefas e da agenda (ADR 0021), com a API simulada no `fetch`. Confere a busca
 * em lote, o "não encontrada", o aviso quando a equipe cai, que erro de verdade não é escondido e que o
 * vínculo atual nunca some do formulário (senão salvar apagaria o vínculo sem ninguém pedir).
 */
import { papelTemPermissao, type Papel } from '@central/contratos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessaoDaCentral } from './sessao';
import {
  NOME_INDISPONIVEL,
  lerChaveDoVinculo,
  nomeDoResponsavel,
  nomeDoVinculo,
  nomesDosVinculos,
  opcoesDeVinculo,
} from './referencias';

// Fora do Next: `server-only` recusaria a importação, e cookies()/headers() só existem dentro de uma requisição.
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ toString: () => 'sessao=valor-de-teste' }),
  headers: async () => new Headers(),
}));
vi.mock('next/navigation', () => ({
  redirect: (destino: string) => {
    throw new Error(`redirect:${destino}`);
  },
}));

const ANA = '00000000-0000-4000-8000-000000000001';
const BIA = '00000000-0000-4000-8000-000000000002';
const CAIO = '00000000-0000-4000-8000-000000000003';

function sessaoDe(papel: Papel): SessaoDaCentral {
  return {
    usuario: { id: 'usuario-de-teste', nome: 'Diretora Teste', email: 'diretora@exemplo.com.br' },
    unidade: { id: 'unidade-de-teste', nome: 'Unidade Teste' },
    papel,
    papelGravado: papel,
    pode: (permissao) => papelTemPermissao(papel, permissao),
  };
}
const diretora = sessaoDe('diretora');

interface Resposta {
  status: number;
  corpo: unknown;
}
const pagina = (itens: { id: string; nome: string }[]): Resposta => ({
  status: 200,
  corpo: { itens, total: itens.length, pagina: 1, tamanhoPagina: 100 },
});
const equipeFora: Resposta = { status: 503, corpo: { codigo: 'SERVICO_INDISPONIVEL', detail: 'Indisponível.' } };

let responder: (url: URL) => Resposta;
const chamadas: URL[] = [];

beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (endereco: string) => {
      const url = new URL(endereco);
      chamadas.push(url);
      const { status, corpo } = responder(url);
      return new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('lerChaveDoVinculo', () => {
  it('lê "tipo:id" vindo da URL', () => {
    expect(lerChaveDoVinculo(`consultora:${ANA}`)).toEqual({ tipo: 'consultora', id: ANA });
    expect(lerChaveDoVinculo(`potencial:${CAIO}`)).toEqual({ tipo: 'potencial', id: CAIO });
  });

  it.each(['', 'consultora', `cliente:${ANA}`, 'consultora:abc', `consultora:${ANA}:extra`, undefined])(
    'ignora formato inesperado: %s',
    (chave) => {
      expect(lerChaveDoVinculo(chave)).toBeNull();
    },
  );
});

describe('nomes na tela', () => {
  it('sem nome, um aviso no lugar (com a concordância de cada tipo)', () => {
    const nomes = new Map([[`consultora:${ANA}`, 'Ana']]);
    expect(nomeDoVinculo({ tipo: 'consultora', id: ANA }, nomes)).toBe('Ana');
    expect(nomeDoVinculo({ tipo: 'consultora', id: BIA }, nomes)).toBe('Consultora não encontrada');
    expect(nomeDoVinculo({ tipo: 'potencial', id: CAIO }, null)).toBe('Potencial não encontrado');
  });

  it('responsável vazio ou que saiu da unidade', () => {
    const pessoas = [{ id: 'usuario-de-teste', nome: 'Diretora Teste' }];
    expect(nomeDoResponsavel('usuario-de-teste', pessoas)).toBe('Diretora Teste');
    expect(nomeDoResponsavel(null, pessoas)).toBe('Sem responsável');
    expect(nomeDoResponsavel('outra-pessoa', pessoas)).toBe('Pessoa sem acesso à unidade');
  });
});

describe('nomesDosVinculos', () => {
  it('busca em lote: uma chamada por tipo, sem IDs repetidos, inclusive arquivadas e convertidos', async () => {
    responder = (url) =>
      url.pathname === '/api/consultoras' ? pagina([{ id: ANA, nome: 'Ana' }]) : pagina([{ id: CAIO, nome: 'Caio' }]);
    const nomes = await nomesDosVinculos(diretora, [
      { tipo: 'consultora', id: ANA },
      { tipo: 'consultora', id: ANA },
      { tipo: 'consultora', id: BIA },
      { tipo: 'potencial', id: CAIO },
    ]);

    expect(chamadas.map((url) => url.pathname).toSorted()).toEqual(['/api/consultoras', '/api/potenciais']);
    const consultoras = chamadas.find((url) => url.pathname === '/api/consultoras');
    expect(consultoras?.searchParams.get('ids')).toBe(`${ANA},${BIA}`);
    expect(consultoras?.searchParams.get('situacao')).toBe('todas');
    expect(chamadas.find((url) => url.pathname === '/api/potenciais')?.searchParams.get('etapa')).toBe('todas');
    // BIA não veio (ex.: é de outra unidade): fica sem nome e a tela mostra "não encontrada".
    expect([...nomes]).toEqual([
      [`consultora:${ANA}`, 'Ana'],
      [`potencial:${CAIO}`, 'Caio'],
    ]);
  });

  it('mais de 100 IDs de um tipo: pede os 100 primeiros, e os outros ganham o aviso (não "não encontrada")', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    responder = (url) => pagina((url.searchParams.get('ids') ?? '').split(',').map((id) => ({ id, nome: 'Ana' })));
    const nomes = await nomesDosVinculos(
      diretora,
      ids.map((id) => ({ tipo: 'consultora', id })),
    );

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.searchParams.get('ids')?.split(',')).toEqual(ids.slice(0, 100));
    expect(nomeDoVinculo({ tipo: 'consultora', id: ids[0] ?? '' }, nomes)).toBe('Ana');
    expect(nomeDoVinculo({ tipo: 'consultora', id: ids[100] ?? '' }, nomes)).toBe(NOME_INDISPONIVEL);
  });

  it('com a equipe fora do ar, a tela abre e os nomes viram aviso', async () => {
    responder = () => equipeFora;
    const nomes = await nomesDosVinculos(diretora, [{ tipo: 'consultora', id: ANA }]);
    expect(nomeDoVinculo({ tipo: 'consultora', id: ANA }, nomes)).toBe(NOME_INDISPONIVEL);
  });

  it('erro que não é queda do serviço continua aparecendo', async () => {
    responder = () => ({ status: 400, corpo: { codigo: 'VALIDACAO', detail: 'Parâmetros inválidos.' } });
    await expect(nomesDosVinculos(diretora, [{ tipo: 'consultora', id: ANA }])).rejects.toMatchObject({
      status: 400,
    });
  });

  it('sessão expirada leva ao login, mesmo numa busca de apoio', async () => {
    responder = () => ({ status: 401, corpo: { codigo: 'NAO_AUTENTICADO' } });
    await expect(nomesDosVinculos(diretora, [{ tipo: 'potencial', id: CAIO }])).rejects.toThrow('redirect:/entrar');
  });

  it('sem vínculo ou sem permissão de leitura, nem chama a API', async () => {
    responder = () => pagina([]);
    expect((await nomesDosVinculos(diretora, [])).size).toBe(0);
    expect((await nomesDosVinculos(sessaoDe('consultora'), [{ tipo: 'consultora', id: ANA }])).size).toBe(0);
    expect(chamadas).toHaveLength(0);
  });
});

describe('opcoesDeVinculo', () => {
  it('lista consultoras ativas e potenciais em andamento, em ordem alfabética', async () => {
    responder = (url) =>
      url.pathname === '/api/consultoras'
        ? pagina([
            { id: BIA, nome: 'Bia' },
            { id: ANA, nome: 'Ana' },
          ])
        : pagina([{ id: CAIO, nome: 'Caio' }]);
    const opcoes = await opcoesDeVinculo(diretora, null);

    expect(opcoes.consultoras.map((opcao) => opcao.nome)).toEqual(['Ana', 'Bia']);
    expect(opcoes.potenciais).toEqual([{ id: CAIO, nome: 'Caio' }]);
    expect(chamadas.find((url) => url.pathname === '/api/consultoras')?.searchParams.get('situacao')).toBe('ativas');
    expect(chamadas.find((url) => url.pathname === '/api/potenciais')?.searchParams.get('etapa')).toBe('em_andamento');
  });

  it('o vínculo atual entra mesmo fora da lista (arquivada) e não se repete', async () => {
    responder = (url) =>
      url.searchParams.has('ids') ? pagina([{ id: BIA, nome: 'Bia' }]) : pagina([{ id: ANA, nome: 'Ana' }]);
    const arquivada = await opcoesDeVinculo(diretora, { tipo: 'consultora', id: BIA });
    expect(arquivada.consultoras).toEqual([
      { id: ANA, nome: 'Ana' },
      { id: BIA, nome: 'Bia' },
    ]);

    const naLista = await opcoesDeVinculo(diretora, { tipo: 'consultora', id: ANA });
    expect(naLista.consultoras.filter((opcao) => opcao.id === ANA)).toHaveLength(1);
  });

  it('o vínculo atual sem nome continua selecionável (salvar não o apaga)', async () => {
    responder = () => pagina([]);
    const opcoes = await opcoesDeVinculo(diretora, { tipo: 'potencial', id: CAIO });
    expect(opcoes.potenciais).toEqual([{ id: CAIO, nome: 'Potencial não encontrado' }]);
  });

  it('com a equipe fora do ar, o formulário abre com o vínculo atual', async () => {
    responder = () => equipeFora;
    const opcoes = await opcoesDeVinculo(diretora, { tipo: 'consultora', id: ANA });
    expect(opcoes).toEqual({ consultoras: [{ id: ANA, nome: NOME_INDISPONIVEL }], potenciais: [] });
  });
});
