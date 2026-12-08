/**
 * Metas (tela 11): metas e pontos do mês, fechamento e reabertura, histórico mensal, marcos de carreira, isolamento
 * entre unidades e papéis. O sistema não calcula elegibilidade: os testes conferem só o que foi gravado.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  hojeNoFuso,
  MAXIMO_DE_MARCOS_POR_UNIDADE,
  mesDeMetasVazio,
  mesDoDia,
  somarMeses,
  type Marco,
  type MesDeMetas,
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

const mesAtual = () => mesDoDia(hojeNoFuso());

/** Data relativa a hoje (no fuso da unidade), em AAAA-MM-DD. */
function dia(deslocamento: number): string {
  const data = new Date(`${hojeNoFuso()}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + deslocamento);
  return data.toISOString().slice(0, 10);
}

async function gravar(cliente: Cliente, mes: string, dados: Record<string, unknown>): Promise<MesDeMetas> {
  const resposta = await cliente.put(`/api/metas/${mes}`, dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<MesDeMetas>();
}

async function fechar(cliente: Cliente, mes: string, dados: Record<string, unknown>): Promise<MesDeMetas> {
  const resposta = await cliente.post(`/api/metas/${mes}/fechamento`, dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<MesDeMetas>();
}

async function criarMarco(cliente: Cliente, dados: Record<string, unknown>): Promise<Marco> {
  const resposta = await cliente.post('/api/metas/marcos', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Marco>();
}

describe('metas do mês', () => {
  it('mês sem nada gravado volta vazio (sem 404)', async () => {
    const unidade = novaUnidade();
    const resposta = await unidade.get(`/api/metas/${mesAtual()}`);
    expect(resposta.status).toBe(200);
    expect(resposta.json<MesDeMetas>()).toEqual(mesDeMetasVazio(mesAtual()));
  });

  it('grava as metas e os pontos; gravar de novo substitui tudo (campo ausente fica vazio)', async () => {
    const unidade = novaUnidade();
    const mes = mesAtual();
    const primeiro = await gravar(unidade, mes, {
      metaPontos: 10_000,
      metaInicios: 10,
      metaAtivas: 40,
      metaA3: 8,
      pontos: 3_500,
      observacoes: 'Meta interna do PDF, a validar',
    });
    expect(primeiro).toMatchObject({
      mes,
      metaPontos: 10_000,
      metaInicios: 10,
      metaAtivas: 40,
      metaA3: 8,
      pontos: 3_500,
      inicios: null,
      fechadoEm: null,
      observacoes: 'Meta interna do PDF, a validar',
    });
    expect(primeiro.atualizadoEm).not.toBeNull();

    const segundo = await gravar(unidade, mes, { metaPontos: 12_000 });
    expect(segundo).toMatchObject({ metaPontos: 12_000, metaInicios: null, pontos: null, observacoes: null });
    expect((await unidade.get(`/api/metas/${mes}`)).json<MesDeMetas>()).toEqual(segundo);
  });

  it('aceita metas de mês futuro (planejamento), mas não pontos realizados no futuro', async () => {
    const unidade = novaUnidade();
    const proximo = somarMeses(mesAtual(), 1);
    expect((await gravar(unidade, proximo, { metaInicios: 12 })).metaInicios).toBe(12);
    const resposta = await unidade.put(`/api/metas/${proximo}`, { metaInicios: 12, pontos: 100 });
    expect(resposta.status).toBe(422);
    expect(resposta.json()).toMatchObject({ codigo: 'MES_NO_FUTURO' });
  });

  it('recusa mês e corpo inválidos', async () => {
    const unidade = novaUnidade();
    for (const mes of ['2026-13', '2026-1', '1999-12', 'atual']) {
      expect((await unidade.get(`/api/metas/${mes}`)).status, mes).toBe(400);
      expect((await unidade.put(`/api/metas/${mes}`, {})).status, mes).toBe(400);
    }
    for (const corpo of [
      { metaPontos: -1 },
      { metaInicios: 2.5 },
      { pontos: '10' },
      { inicios: 3 },
      { unidadeId: 'x' },
    ]) {
      expect((await unidade.put(`/api/metas/${mesAtual()}`, corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
  });
});

describe('fechamento do mês', () => {
  it('fecha com o realizado confirmado; fechado é somente leitura até reabrir', async () => {
    const unidade = novaUnidade();
    const mes = somarMeses(mesAtual(), -1);
    await gravar(unidade, mes, { metaInicios: 10, pontos: 8_000 });

    const fechado = await fechar(unidade, mes, { inicios: 7, ativas: 31, a3: 5, pontos: 9_200 });
    expect(fechado).toMatchObject({ metaInicios: 10, inicios: 7, ativas: 31, a3: 5, pontos: 9_200 });
    expect(fechado.fechadoEm).not.toBeNull();

    const alterar = await unidade.put(`/api/metas/${mes}`, { metaInicios: 1 });
    expect(alterar.status).toBe(409);
    expect(alterar.json()).toMatchObject({ codigo: 'MES_FECHADO' });
    const deNovo = await unidade.post(`/api/metas/${mes}/fechamento`, { inicios: 1, ativas: 1, a3: 1 });
    expect(deNovo.status).toBe(409);
    expect((await unidade.get(`/api/metas/${mes}`)).json<MesDeMetas>()).toEqual(fechado);

    const reaberto = await unidade.post(`/api/metas/${mes}/reabertura`);
    expect(reaberto.status).toBe(200);
    // Reabrir limpa o realizado do fechamento; metas e pontos ficam.
    expect(reaberto.json<MesDeMetas>()).toMatchObject({
      metaInicios: 10,
      pontos: 9_200,
      inicios: null,
      ativas: null,
      a3: null,
      fechadoEm: null,
    });
    expect((await unidade.put(`/api/metas/${mes}`, { metaInicios: 11 })).status).toBe(200);
  });

  it('fecha um mês sem nada gravado; pontos podem ficar sem dado', async () => {
    const unidade = novaUnidade();
    const fechado = await fechar(unidade, mesAtual(), { inicios: 0, ativas: 0, a3: 0 });
    expect(fechado).toMatchObject({ metaPontos: null, pontos: null, inicios: 0, ativas: 0, a3: 0 });
  });

  it('sem pontos no corpo, o fechamento mantém os pontos digitados; com null, apaga', async () => {
    const unidade = novaUnidade();
    const mes = somarMeses(mesAtual(), -2);
    await gravar(unidade, mes, { metaPontos: 10_000, pontos: 8_000 });
    expect(await fechar(unidade, mes, { inicios: 1, ativas: 2, a3: 3 })).toMatchObject({ pontos: 8_000 });

    await unidade.post(`/api/metas/${mes}/reabertura`);
    expect(await fechar(unidade, mes, { inicios: 1, ativas: 2, a3: 3, pontos: null })).toMatchObject({ pontos: null });
  });

  it('não fecha mês futuro e exige inícios, ativas e A3', async () => {
    const unidade = novaUnidade();
    const futuro = await unidade.post(`/api/metas/${somarMeses(mesAtual(), 1)}/fechamento`, {
      inicios: 1,
      ativas: 1,
      a3: 1,
    });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'MES_NO_FUTURO' });
    for (const corpo of [{ inicios: 1, ativas: 1 }, { inicios: 1, ativas: 1, a3: null }, {}]) {
      expect((await unidade.post(`/api/metas/${mesAtual()}/fechamento`, corpo)).status, JSON.stringify(corpo)).toBe(
        400,
      );
    }
  });

  it('reabrir um mês aberto ou vazio não muda nada', async () => {
    const unidade = novaUnidade();
    const vazio = await unidade.post(`/api/metas/${mesAtual()}/reabertura`);
    expect(vazio.json<MesDeMetas>()).toEqual(mesDeMetasVazio(mesAtual()));
    const aberto = await gravar(unidade, mesAtual(), { metaA3: 3 });
    expect((await unidade.post(`/api/metas/${mesAtual()}/reabertura`)).json<MesDeMetas>()).toEqual(aberto);
  });

  it('gravar e fechar ao mesmo tempo nunca alteram um mês fechado', async () => {
    const unidade = novaUnidade();
    const mes = mesAtual();
    const respostas = await Promise.all([
      unidade.post(`/api/metas/${mes}/fechamento`, { inicios: 2, ativas: 10, a3: 1 }),
      unidade.put(`/api/metas/${mes}`, { metaInicios: 9 }),
      unidade.post(`/api/metas/${mes}/fechamento`, { inicios: 3, ativas: 11, a3: 2 }),
    ]);
    const final = (await unidade.get(`/api/metas/${mes}`)).json<MesDeMetas>();
    expect(final.fechadoEm).not.toBeNull();
    // Um fechamento vence; o outro recebe 409. O PUT só passa se chegou antes do fechamento.
    expect(respostas.filter((r) => r.status === 409).length).toBeGreaterThanOrEqual(1);
    const fechamentoQueVenceu = [respostas[0], respostas[2]].find((r) => r?.status === 200);
    expect(fechamentoQueVenceu?.json<MesDeMetas>()).toMatchObject({
      inicios: final.inicios,
      ativas: final.ativas,
      a3: final.a3,
    });
  });
});

describe('histórico mensal', () => {
  it('lista os meses com algo gravado, do mais recente para trás; sem intervalo, os 12 meses até o atual', async () => {
    const unidade = novaUnidade();
    const atual = mesAtual();
    await gravar(unidade, atual, { metaPontos: 1 });
    await gravar(unidade, somarMeses(atual, -3), { metaPontos: 2 });
    await fechar(unidade, somarMeses(atual, -11), { inicios: 1, ativas: 2, a3: 3 });
    await gravar(unidade, somarMeses(atual, -12), { metaPontos: 4 });
    await gravar(unidade, somarMeses(atual, 1), { metaPontos: 5 });

    const padrao = (await unidade.get('/api/metas')).json<MesDeMetas[]>();
    expect(padrao.map((mes) => mes.mes)).toEqual([atual, somarMeses(atual, -3), somarMeses(atual, -11)]);

    const intervalo = (await unidade.get(`/api/metas?de=${somarMeses(atual, -12)}&ate=${somarMeses(atual, 1)}`)).json<
      MesDeMetas[]
    >();
    expect(intervalo).toHaveLength(5);
    expect(intervalo[0]?.mes).toBe(somarMeses(atual, 1));
  });

  it('recusa intervalo invertido, mês inválido e mais de 36 meses', async () => {
    const unidade = novaUnidade();
    expect((await unidade.get('/api/metas?de=2026-12&ate=2026-01')).status).toBe(400);
    expect((await unidade.get('/api/metas?de=2026-1')).status).toBe(400);
    expect((await unidade.get('/api/metas?de=2023-01&ate=2025-12')).status).toBe(200);
    expect((await unidade.get('/api/metas?de=2023-01&ate=2026-01')).status).toBe(400);
    expect((await unidade.get('/api/metas?mes=2026-01')).status).toBe(400);
  });
});

describe('marcos de carreira', () => {
  it('começa vazio; cria, edita, marca o alcance e ordena pela data-alvo', async () => {
    const unidade = novaUnidade();
    expect((await unidade.get('/api/metas/marcos')).json<Marco[]>()).toEqual([]);

    const carroRosa = await criarMarco(unidade, {
      nome: 'Carro Rosa',
      criterio: 'A validar no regulamento',
      dataAlvo: '2027-06-20',
    });
    const qualificacao = await criarMarco(unidade, { nome: 'Qualificação', dataAlvo: '2026-12-31' });
    const semData = await criarMarco(unidade, { nome: 'Diretoria' });
    expect(carroRosa).toMatchObject({ criterio: 'A validar no regulamento', alcancadoEm: null, arquivadoEm: null });

    const lista = (await unidade.get('/api/metas/marcos')).json<Marco[]>();
    expect(lista.map((marco) => marco.nome)).toEqual(['Qualificação', 'Carro Rosa', 'Diretoria']);

    const alcancado = await unidade.patch(`/api/metas/marcos/${qualificacao.id}`, { alcancadoEm: hojeNoFuso() });
    expect(alcancado.status).toBe(200);
    expect(alcancado.json<Marco>().alcancadoEm).toBe(hojeNoFuso());
    expect((await unidade.get(`/api/metas/marcos/${semData.id}`)).json<Marco>().nome).toBe('Diretoria');
  });

  it('recusa alcance no futuro, nome repetido (arquivados inclusive) e dados inválidos', async () => {
    const unidade = novaUnidade();
    const futuro = await unidade.post('/api/metas/marcos', { nome: 'Diretoria', alcancadoEm: dia(1) });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });

    const marco = await criarMarco(unidade, { nome: 'Diretoria' });
    await unidade.post(`/api/metas/marcos/${marco.id}/arquivar`);
    const repetido = await unidade.post('/api/metas/marcos', { nome: 'DIRETORIA' });
    expect(repetido.status).toBe(409);
    expect(repetido.json()).toMatchObject({ codigo: 'MARCO_DUPLICADO' });

    for (const corpo of [
      { nome: 'D' },
      { nome: 'Válido', dataAlvo: '31/12/2026' },
      { nome: 'Válido', elegivel: true },
    ]) {
      expect((await unidade.post('/api/metas/marcos', corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
    expect((await unidade.patch(`/api/metas/marcos/${marco.id}`, {})).status).toBe(400);
    expect((await unidade.get('/api/metas/marcos/nao-e-uuid')).status).toBe(400);
    expect((await unidade.get(`/api/metas/marcos/${randomUUID()}`)).status).toBe(404);
  });

  it('arquivado sai da lista e é somente leitura até desarquivar', async () => {
    const unidade = novaUnidade();
    const marco = await criarMarco(unidade, { nome: 'Temporário' });
    const arquivado = (await unidade.post(`/api/metas/marcos/${marco.id}/arquivar`)).json<Marco>();
    expect(arquivado.arquivadoEm).not.toBeNull();
    // Arquivar de novo não muda nada.
    expect((await unidade.post(`/api/metas/marcos/${marco.id}/arquivar`)).json<Marco>()).toEqual(arquivado);
    expect((await unidade.get('/api/metas/marcos')).json<Marco[]>()).toEqual([]);
    expect((await unidade.get('/api/metas/marcos?situacao=arquivados')).json<Marco[]>()).toHaveLength(1);

    const editar = await unidade.patch(`/api/metas/marcos/${marco.id}`, { nome: 'Mudado' });
    expect(editar.status).toBe(409);
    expect(editar.json()).toMatchObject({ codigo: 'MARCO_ARQUIVADO' });

    expect((await unidade.post(`/api/metas/marcos/${marco.id}/desarquivar`)).json<Marco>().arquivadoEm).toBeNull();
    expect((await unidade.patch(`/api/metas/marcos/${marco.id}`, { nome: 'Mudado' })).status).toBe(200);
  });

  it(`a unidade tem no máximo ${MAXIMO_DE_MARCOS_POR_UNIDADE} marcos, arquivados inclusive`, async () => {
    const unidade = novaUnidade();
    // Um de cada vez: cada criação trava a lista da unidade.
    for (let i = 0; i < MAXIMO_DE_MARCOS_POR_UNIDADE; i++) {
      await criarMarco(unidade, { nome: `Marco ${i}` });
    }
    const passou = await unidade.post('/api/metas/marcos', { nome: 'Um a mais' });
    expect(passou.status).toBe(409);
    expect(passou.json()).toMatchObject({ codigo: 'LIMITE_DE_MARCOS' });
  });
});

describe('isolamento e papéis', () => {
  it('outra unidade não vê nem altera os meses e marcos', async () => {
    const unidade = novaUnidade();
    const outraUnidade = novaUnidade();
    const mes = mesAtual();
    await gravar(unidade, mes, { metaPontos: 5_000 });
    const marco = await criarMarco(unidade, { nome: 'Só da unidade A' });

    expect((await outraUnidade.get(`/api/metas/${mes}`)).json<MesDeMetas>()).toEqual(mesDeMetasVazio(mes));
    expect((await outraUnidade.get('/api/metas')).json()).toEqual([]);
    expect((await outraUnidade.get(`/api/metas/marcos/${marco.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/metas/marcos/${marco.id}`, { nome: 'Invadido' })).status).toBe(404);
    expect((await outraUnidade.post(`/api/metas/marcos/${marco.id}/arquivar`)).status).toBe(404);
    expect((await outraUnidade.get('/api/metas/marcos?situacao=todos')).json()).toEqual([]);

    // Gravar o mesmo mês na outra unidade cria o registro DELA, sem tocar no da primeira.
    await gravar(outraUnidade, mes, { metaPontos: 1 });
    expect((await unidade.get(`/api/metas/${mes}`)).json<MesDeMetas>().metaPontos).toBe(5_000);
    expect((await unidade.get(`/api/metas/marcos/${marco.id}`)).json<Marco>().nome).toBe('Só da unidade A');
  });

  it('a administradora pode tudo; a consultora não vê as metas (403)', async () => {
    const unidadeId = randomUUID();
    const administrador = new Cliente(app, novoContexto('administrador', unidadeId));
    const consultora = new Cliente(app, novoContexto('consultora', unidadeId));
    expect((await administrador.put(`/api/metas/${mesAtual()}`, { metaA3: 2 })).status).toBe(200);
    expect((await administrador.post('/api/metas/marcos', { nome: 'Qualificação' })).status).toBe(201);

    const marco = randomUUID();
    for (const [metodo, url, corpo] of [
      ['GET', '/api/metas', undefined],
      ['GET', `/api/metas/${mesAtual()}`, undefined],
      ['PUT', `/api/metas/${mesAtual()}`, { metaA3: 1 }],
      ['POST', `/api/metas/${mesAtual()}/fechamento`, { inicios: 1, ativas: 1, a3: 1 }],
      ['POST', `/api/metas/${mesAtual()}/reabertura`, {}],
      ['GET', '/api/metas/marcos', undefined],
      ['POST', '/api/metas/marcos', { nome: 'Tentativa' }],
      ['PATCH', `/api/metas/marcos/${marco}`, { nome: 'Tentativa' }],
      ['POST', `/api/metas/marcos/${marco}/arquivar`, {}],
    ] as const) {
      expect((await consultora.requisitar(metodo, url, corpo)).status, `${metodo} ${url}`).toBe(403);
    }
  });
});
