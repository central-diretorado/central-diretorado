/**
 * Trilhas individuais (tela 10): trilha padrão e etapas, plano individual copiado da trilha, registro "assistiu x
 * executou", concorrência, isolamento entre unidades e papéis.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  hojeNoFuso,
  MAXIMO_DE_ETAPAS,
  MAXIMO_DE_TRILHAS_POR_UNIDADE,
  type PlanoIndividual,
  type Trilha,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirDesenvolvimento } from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirDesenvolvimento();
});

afterAll(async () => {
  await app?.close();
});

/** Cada teste com a própria unidade: nada gravado no começo. */
const novaUnidade = () => new Cliente(app, novoContexto('diretora'));

/** Data relativa a hoje (no fuso da unidade), em AAAA-MM-DD. */
function dia(deslocamento: number): string {
  const data = new Date(`${hojeNoFuso()}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + deslocamento);
  return data.toISOString().slice(0, 10);
}

async function criarTrilha(cliente: Cliente, nome = 'Primeiros 30 dias', temas: string[] = []): Promise<Trilha> {
  const resposta = await cliente.post('/api/trilhas', { nome });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  let trilha = resposta.json<Trilha>();
  for (const tema of temas) trilha = await incluirEtapa(cliente, trilha.id, { tema });
  return trilha;
}

async function incluirEtapa(cliente: Cliente, trilhaId: string, etapa: Record<string, unknown>): Promise<Trilha> {
  const resposta = await cliente.post(`/api/trilhas/${trilhaId}/etapas`, etapa);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<Trilha>();
}

async function criarPlano(cliente: Cliente, dados: Record<string, unknown>): Promise<PlanoIndividual> {
  const resposta = await cliente.post('/api/trilhas/planos', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<PlanoIndividual>();
}

const temas = (etapas: { tema: string }[]) => etapas.map((etapa) => etapa.tema);

describe('trilha padrão', () => {
  it('cria vazia, recebe etapas com ID fixo e muda nome e descrição', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade);
    expect(trilha).toMatchObject({ nome: 'Primeiros 30 dias', descricao: null, etapas: [], planosEmAndamento: 0 });

    const comEtapa = await incluirEtapa(unidade, trilha.id, {
      tema: ' Dia 1: boas-vindas ',
      conteudo: 'Vídeo de abertura',
      tarefa: '',
      link: 'https://exemplo.com/aula-1',
    });
    expect(comEtapa.etapas).toEqual([
      {
        id: expect.any(String),
        tema: 'Dia 1: boas-vindas',
        conteudo: 'Vídeo de abertura',
        tarefa: null,
        link: 'https://exemplo.com/aula-1',
      },
    ]);

    const alterada = await unidade.patch(`/api/trilhas/${trilha.id}`, { descricao: 'Para quem acabou de iniciar' });
    expect(alterada.json<Trilha>()).toMatchObject({
      nome: 'Primeiros 30 dias',
      descricao: 'Para quem acabou de iniciar',
    });
    expect((await unidade.get('/api/trilhas')).json<Trilha[]>().map((t) => t.id)).toEqual([trilha.id]);
  });

  it('altera, move e remove etapas pelo ID, sem mudar o ID das outras', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1', 'Dia 2', 'Dia 3']);
    const [um, dois, tres] = trilha.etapas as [Trilha['etapas'][0], Trilha['etapas'][0], Trilha['etapas'][0]];

    const alterada = await unidade.put(`/api/trilhas/${trilha.id}/etapas/${dois.id}`, { tema: 'Dia 2 revisto' });
    expect(alterada.status).toBe(200);
    expect(alterada.json<Trilha>().etapas[1]).toEqual({
      id: dois.id,
      tema: 'Dia 2 revisto',
      conteudo: null,
      tarefa: null,
      link: null,
    });

    const movida = await unidade.post(`/api/trilhas/${trilha.id}/etapas/${tres.id}/mover`, { posicao: 1 });
    expect(movida.json<Trilha>().etapas.map((etapa) => etapa.id)).toEqual([tres.id, um.id, dois.id]);

    const removida = await unidade.post(`/api/trilhas/${trilha.id}/etapas/${um.id}/remover`);
    expect(removida.status).toBe(200);
    expect(temas(removida.json<Trilha>().etapas)).toEqual(['Dia 3', 'Dia 2 revisto']);

    for (const resposta of [
      await unidade.put(`/api/trilhas/${trilha.id}/etapas/${um.id}`, { tema: 'Sumida' }),
      await unidade.post(`/api/trilhas/${trilha.id}/etapas/${um.id}/remover`),
      await unidade.post(`/api/trilhas/${trilha.id}/etapas/${um.id}/mover`, { posicao: 1 }),
    ]) {
      expect(resposta.status).toBe(404);
      expect(resposta.json()).toMatchObject({ codigo: 'ETAPA_NAO_ENCONTRADA' });
    }
  });

  it('valida a entrada: tema, link só https e campos a mais', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade);
    for (const corpo of [
      {},
      { tema: 'x' },
      { tema: 'Dia 1', link: 'http://exemplo.com' },
      { tema: 'Dia 1', link: 'javascript:alert(1)' },
      { tema: 'Dia 1', id: randomUUID() },
    ]) {
      expect((await unidade.post(`/api/trilhas/${trilha.id}/etapas`, corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
    expect((await unidade.post('/api/trilhas', { nome: 'a' })).status).toBe(400);
    expect((await unidade.patch(`/api/trilhas/${trilha.id}`, {})).status).toBe(400);
    expect((await unidade.get('/api/trilhas/nao-e-id')).status).toBe(400);
    expect((await unidade.post(`/api/trilhas/${trilha.id}/etapas/${randomUUID()}/mover`, { posicao: 0 })).status).toBe(
      400,
    );
  });

  it('nome único na unidade, sem diferença de maiúsculas', async () => {
    const unidade = novaUnidade();
    await criarTrilha(unidade, 'Qualificação');
    const repetida = await unidade.post('/api/trilhas', { nome: 'QUALIFICAÇÃO' });
    expect(repetida.status).toBe(409);
    expect(repetida.json()).toMatchObject({ codigo: 'TRILHA_DUPLICADA' });
  });

  it('arquivada é somente leitura até ser desarquivada; arquivar é idempotente', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1']);
    const etapaId = trilha.etapas[0]!.id;
    expect((await unidade.post(`/api/trilhas/${trilha.id}/arquivar`)).json<Trilha>().arquivadoEm).not.toBeNull();
    expect((await unidade.post(`/api/trilhas/${trilha.id}/arquivar`)).status).toBe(200);

    for (const resposta of [
      await unidade.patch(`/api/trilhas/${trilha.id}`, { nome: 'Outra' }),
      await unidade.post(`/api/trilhas/${trilha.id}/etapas`, { tema: 'Dia 2' }),
      await unidade.put(`/api/trilhas/${trilha.id}/etapas/${etapaId}`, { tema: 'Dia 1b' }),
      await unidade.post(`/api/trilhas/${trilha.id}/etapas/${etapaId}/remover`),
      await unidade.post('/api/trilhas/planos', { consultoraId: randomUUID(), trilhaId: trilha.id }),
    ]) {
      expect(resposta.status).toBe(409);
      expect(resposta.json()).toMatchObject({ codigo: 'TRILHA_ARQUIVADA' });
    }
    expect((await unidade.get('/api/trilhas')).json()).toEqual([]);
    expect((await unidade.get('/api/trilhas?situacao=arquivados')).json<Trilha[]>()).toHaveLength(1);

    expect((await unidade.post(`/api/trilhas/${trilha.id}/desarquivar`)).json<Trilha>().arquivadoEm).toBeNull();
    expect((await unidade.patch(`/api/trilhas/${trilha.id}`, { nome: 'Outra' })).status).toBe(200);
  });

  it(`no máximo ${MAXIMO_DE_ETAPAS} etapas`, async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade);
    for (let i = 1; i <= MAXIMO_DE_ETAPAS; i++) await incluirEtapa(unidade, trilha.id, { tema: `Dia ${i}` });
    const demais = await unidade.post(`/api/trilhas/${trilha.id}/etapas`, { tema: 'Dia a mais' });
    expect(demais.status).toBe(409);
    expect(demais.json()).toMatchObject({ codigo: 'LIMITE_DE_ETAPAS' });
  });

  it('etapas incluídas ao mesmo tempo não se perdem (a trilha é travada)', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade);
    const respostas = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => unidade.post(`/api/trilhas/${trilha.id}/etapas`, { tema: `Dia ${i}` })),
    );
    expect(respostas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const final = (await unidade.get(`/api/trilhas/${trilha.id}`)).json<Trilha>();
    expect(temas(final.etapas).sort((a, b) => a.localeCompare(b))).toEqual([
      'Dia 1',
      'Dia 2',
      'Dia 3',
      'Dia 4',
      'Dia 5',
    ]);
  });

  it(`no máximo ${MAXIMO_DE_TRILHAS_POR_UNIDADE} trilhas por unidade, também em pedidos simultâneos`, async () => {
    const unidade = novaUnidade();
    for (let i = 1; i < MAXIMO_DE_TRILHAS_POR_UNIDADE; i++) await criarTrilha(unidade, `Trilha ${i}`);
    const respostas = await Promise.all(
      ['A', 'B', 'C'].map((letra) => unidade.post('/api/trilhas', { nome: `Trilha ${letra}` })),
    );
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409, 409]);
    expect(respostas.find((r) => r.status === 409)?.json()).toMatchObject({ codigo: 'LIMITE_DE_TRILHAS' });
  });
});

describe('plano individual', () => {
  it('copia as etapas da trilha; plano e trilha mudam cada um por si', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1', 'Dia 2']);
    const consultoraId = randomUUID();
    const plano = await criarPlano(unidade, {
      consultoraId,
      trilhaId: trilha.id,
      objetivo: 'Qualificação até dezembro',
      prazo: dia(30),
    });
    expect(plano).toMatchObject({
      consultoraId,
      trilhaId: trilha.id,
      nomeDaTrilha: 'Trilha',
      objetivo: 'Qualificação até dezembro',
      inicio: hojeNoFuso(),
      prazo: dia(30),
      arquivadoEm: null,
    });
    expect(plano.etapas).toEqual(
      trilha.etapas.map((etapa) => ({ ...etapa, assistidoEm: null, executadoEm: null, observacoes: null })),
    );
    expect((await unidade.get(`/api/trilhas/${trilha.id}`)).json<Trilha>().planosEmAndamento).toBe(1);

    // Mudar a trilha não muda o plano...
    await unidade.put(`/api/trilhas/${trilha.id}/etapas/${trilha.etapas[0]!.id}`, { tema: 'Dia 1 novo' });
    await incluirEtapa(unidade, trilha.id, { tema: 'Dia 3' });
    expect(temas((await unidade.get(`/api/trilhas/planos/${plano.id}`)).json<PlanoIndividual>().etapas)).toEqual([
      'Dia 1',
      'Dia 2',
    ]);

    // ...e ajustar o plano não muda a trilha (critério de aceite do PDF).
    const ajustado = await unidade.post(`/api/trilhas/planos/${plano.id}/etapas`, { tema: 'Extra: reforço' });
    expect(ajustado.status).toBe(200);
    await unidade.post(`/api/trilhas/planos/${plano.id}/etapas/${plano.etapas[1]!.id}/remover`);
    expect(temas((await unidade.get(`/api/trilhas/planos/${plano.id}`)).json<PlanoIndividual>().etapas)).toEqual([
      'Dia 1',
      'Extra: reforço',
    ]);
    expect(temas((await unidade.get(`/api/trilhas/${trilha.id}`)).json<Trilha>().etapas)).toEqual([
      'Dia 1 novo',
      'Dia 2',
      'Dia 3',
    ]);
  });

  it('registra "assistiu x executou"; o registro substitui o anterior e sobrevive à mudança do conteúdo', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1', 'Dia 2']);
    const plano = await criarPlano(unidade, { consultoraId: randomUUID(), trilhaId: trilha.id, inicio: dia(-10) });
    const etapaId = plano.etapas[0]!.id;
    const url = `/api/trilhas/planos/${plano.id}/etapas/${etapaId}/registro`;

    const registrado = await unidade.put(url, { assistidoEm: dia(-2), executadoEm: dia(-1), observacoes: 'Ótima' });
    expect(registrado.status).toBe(200);
    expect(registrado.json<PlanoIndividual>().etapas[0]).toMatchObject({
      assistidoEm: dia(-2),
      executadoEm: dia(-1),
      observacoes: 'Ótima',
    });

    const conteudo = await unidade.put(`/api/trilhas/planos/${plano.id}/etapas/${etapaId}`, {
      tema: 'Dia 1 (ajustado)',
    });
    expect(conteudo.json<PlanoIndividual>().etapas[0]).toMatchObject({
      tema: 'Dia 1 (ajustado)',
      executadoEm: dia(-1),
    });

    // Substitui: o que não veio fica vazio.
    const substituido = await unidade.put(url, { assistidoEm: dia(-2) });
    expect(substituido.json<PlanoIndividual>().etapas[0]).toMatchObject({
      assistidoEm: dia(-2),
      executadoEm: null,
      observacoes: null,
    });

    const futuro = await unidade.put(url, { executadoEm: dia(1) });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    expect((await unidade.put(`/api/trilhas/planos/${plano.id}/etapas/${randomUUID()}/registro`, {})).status).toBe(404);
  });

  it('um plano em andamento por consultora, também em pedidos simultâneos', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1']);
    const consultoraId = randomUUID();
    const respostas = await Promise.all([
      unidade.post('/api/trilhas/planos', { consultoraId, trilhaId: trilha.id }),
      unidade.post('/api/trilhas/planos', { consultoraId, trilhaId: trilha.id }),
    ]);
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(respostas.find((r) => r.status === 409)?.json()).toMatchObject({ codigo: 'PLANO_EM_ANDAMENTO' });

    // Arquivado, libera um novo; o antigo não volta enquanto o novo estiver em andamento.
    const primeiro = respostas.find((r) => r.status === 201)!.json<PlanoIndividual>();
    expect((await unidade.post(`/api/trilhas/planos/${primeiro.id}/arquivar`)).status).toBe(200);
    const segundo = await criarPlano(unidade, { consultoraId, trilhaId: trilha.id });
    const desarquivar = await unidade.post(`/api/trilhas/planos/${primeiro.id}/desarquivar`);
    expect(desarquivar.status).toBe(409);
    expect(desarquivar.json()).toMatchObject({ codigo: 'PLANO_EM_ANDAMENTO' });

    const daConsultora = await unidade.get(`/api/trilhas/planos?consultoraId=${consultoraId}&situacao=todos`);
    expect(daConsultora.json<PlanoIndividual[]>().map((p) => p.id)).toEqual([segundo.id, primeiro.id]);
    expect(
      (await unidade.get(`/api/trilhas/planos?consultoraId=${consultoraId}`))
        .json<PlanoIndividual[]>()
        .map((p) => p.id),
    ).toEqual([segundo.id]);
  });

  it('arquivado é somente leitura até ser desarquivado', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1']);
    const plano = await criarPlano(unidade, { consultoraId: randomUUID(), trilhaId: trilha.id });
    const etapaId = plano.etapas[0]!.id;
    await unidade.post(`/api/trilhas/planos/${plano.id}/arquivar`);
    for (const resposta of [
      await unidade.patch(`/api/trilhas/planos/${plano.id}`, { objetivo: 'Outro' }),
      await unidade.post(`/api/trilhas/planos/${plano.id}/etapas`, { tema: 'Extra' }),
      await unidade.put(`/api/trilhas/planos/${plano.id}/etapas/${etapaId}/registro`, { assistidoEm: dia(0) }),
    ]) {
      expect(resposta.status).toBe(409);
      expect(resposta.json()).toMatchObject({ codigo: 'PLANO_ARQUIVADO' });
    }
    expect((await unidade.post(`/api/trilhas/planos/${plano.id}/desarquivar`)).status).toBe(200);
    expect((await unidade.patch(`/api/trilhas/planos/${plano.id}`, { objetivo: 'Outro' })).status).toBe(200);
  });

  it('confere prazo e início, inclusive quando só um dos dois muda', async () => {
    const unidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Trilha', ['Dia 1']);
    expect(
      (await unidade.post('/api/trilhas/planos', { consultoraId: randomUUID(), trilhaId: trilha.id, prazo: dia(-1) }))
        .status,
    ).toBe(400);
    const plano = await criarPlano(unidade, { consultoraId: randomUUID(), trilhaId: trilha.id, prazo: dia(10) });
    expect((await unidade.patch(`/api/trilhas/planos/${plano.id}`, { inicio: dia(11) })).status).toBe(400);
    expect((await unidade.patch(`/api/trilhas/planos/${plano.id}`, { prazo: dia(-1) })).status).toBe(400);
    const semPrazo = await unidade.patch(`/api/trilhas/planos/${plano.id}`, { inicio: dia(11), prazo: null });
    expect(semPrazo.json<PlanoIndividual>()).toMatchObject({ inicio: dia(11), prazo: null });
  });

  it('não cria plano com trilha sem etapas, inexistente ou de outra unidade', async () => {
    const unidade = novaUnidade();
    const vazia = await criarTrilha(unidade);
    const semEtapas = await unidade.post('/api/trilhas/planos', { consultoraId: randomUUID(), trilhaId: vazia.id });
    expect(semEtapas.status).toBe(422);
    expect(semEtapas.json()).toMatchObject({ codigo: 'TRILHA_SEM_ETAPAS' });

    const deOutra = await criarTrilha(novaUnidade(), 'De outra', ['Dia 1']);
    for (const trilhaId of [deOutra.id, randomUUID()]) {
      const resposta = await unidade.post('/api/trilhas/planos', { consultoraId: randomUUID(), trilhaId });
      expect(resposta.status).toBe(404);
      expect(resposta.json()).toMatchObject({ codigo: 'TRILHA_NAO_ENCONTRADA' });
    }
  });
});

describe('isolamento e papéis', () => {
  it('outra unidade não vê nem altera trilhas e planos (404)', async () => {
    const unidade = novaUnidade();
    const outraUnidade = novaUnidade();
    const trilha = await criarTrilha(unidade, 'Só da unidade A', ['Dia 1']);
    const plano = await criarPlano(unidade, { consultoraId: randomUUID(), trilhaId: trilha.id });
    const etapaId = plano.etapas[0]!.id;

    for (const [metodo, url, corpo] of [
      ['GET', `/api/trilhas/${trilha.id}`, undefined],
      ['PATCH', `/api/trilhas/${trilha.id}`, { nome: 'Invadida' }],
      ['POST', `/api/trilhas/${trilha.id}/arquivar`, {}],
      ['POST', `/api/trilhas/${trilha.id}/etapas`, { tema: 'Invasão' }],
      ['GET', `/api/trilhas/planos/${plano.id}`, undefined],
      ['PATCH', `/api/trilhas/planos/${plano.id}`, { objetivo: 'Invadido' }],
      ['POST', `/api/trilhas/planos/${plano.id}/arquivar`, {}],
      ['PUT', `/api/trilhas/planos/${plano.id}/etapas/${etapaId}/registro`, { assistidoEm: dia(0) }],
    ] as const) {
      expect((await outraUnidade.requisitar(metodo, url, corpo)).status, `${metodo} ${url}`).toBe(404);
    }
    expect((await outraUnidade.get('/api/trilhas?situacao=todos')).json()).toEqual([]);
    expect((await outraUnidade.get('/api/trilhas/planos?situacao=todos')).json()).toEqual([]);

    const intacto = (await unidade.get(`/api/trilhas/planos/${plano.id}`)).json<PlanoIndividual>();
    expect(intacto).toMatchObject({ objetivo: null, arquivadoEm: null });
    expect(intacto.etapas[0]?.assistidoEm).toBeNull();
  });

  it('a administradora pode tudo; a consultora não vê as trilhas (403)', async () => {
    const unidadeId = randomUUID();
    const administrador = new Cliente(app, novoContexto('administrador', unidadeId));
    const consultora = new Cliente(app, novoContexto('consultora', unidadeId));
    const trilha = await criarTrilha(administrador, 'Da administradora', ['Dia 1']);
    const plano = await criarPlano(administrador, { consultoraId: randomUUID(), trilhaId: trilha.id });
    const etapaId = plano.etapas[0]!.id;

    for (const [metodo, url, corpo] of [
      ['GET', '/api/trilhas', undefined],
      ['POST', '/api/trilhas', { nome: 'Tentativa' }],
      ['GET', `/api/trilhas/${trilha.id}`, undefined],
      ['PATCH', `/api/trilhas/${trilha.id}`, { nome: 'Tentativa' }],
      ['POST', `/api/trilhas/${trilha.id}/etapas`, { tema: 'Tentativa' }],
      ['GET', '/api/trilhas/planos', undefined],
      ['POST', '/api/trilhas/planos', { consultoraId: randomUUID(), trilhaId: trilha.id }],
      ['GET', `/api/trilhas/planos/${plano.id}`, undefined],
      ['POST', `/api/trilhas/planos/${plano.id}/arquivar`, {}],
      ['PUT', `/api/trilhas/planos/${plano.id}/etapas/${etapaId}/registro`, { assistidoEm: dia(0) }],
    ] as const) {
      expect((await consultora.requisitar(metodo, url, corpo)).status, `${metodo} ${url}`).toBe(403);
    }
  });
});
