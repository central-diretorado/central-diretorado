/**
 * Universidade MK (tela 09): catálogo com os cursos oficiais, cursos novos, arquivamento, registro do status por
 * consultora (sem afetar as outras), resumo do painel, isolamento entre unidades e papéis.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  CURSOS_OFICIAIS,
  hojeNoFuso,
  MAXIMO_DE_CURSOS_POR_UNIDADE,
  type Curso,
  type InclusaoDosCursosOficiais,
  type RegistroDeCurso,
  type ResumoDosCursos,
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

/** Cada teste com a própria unidade: o catálogo começa vazio. */
const novaUnidade = () => new Cliente(app, novoContexto('diretora'));

/** Data relativa a hoje (no fuso da unidade), em AAAA-MM-DD. */
function dia(deslocamento: number): string {
  const data = new Date(`${hojeNoFuso()}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + deslocamento);
  return data.toISOString().slice(0, 10);
}

async function criarCurso(cliente: Cliente, dados: Record<string, unknown>): Promise<Curso> {
  const resposta = await cliente.post('/api/cursos', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Curso>();
}

async function registrar(
  cliente: Cliente,
  cursoId: string,
  consultoraId: string,
  dados: Record<string, unknown>,
): Promise<RegistroDeCurso> {
  const resposta = await cliente.put(`/api/cursos/${cursoId}/registros/${consultoraId}`, dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<RegistroDeCurso>();
}

const titulos = (cursos: Curso[]) => cursos.map((curso) => curso.titulo);

describe('catálogo', () => {
  it('começa vazio; os 7 cursos oficiais entram quando a unidade pede, na ordem do PDF, sem duplicar', async () => {
    const unidade = novaUnidade();
    expect((await unidade.get('/api/cursos')).json<Curso[]>()).toEqual([]);

    const primeira = await unidade.post('/api/cursos/oficiais');
    expect(primeira.status).toBe(200);
    const incluidos = primeira.json<InclusaoDosCursosOficiais>().incluidos;
    expect(incluidos.map(({ titulo, categoria }) => ({ titulo, categoria }))).toEqual(CURSOS_OFICIAIS);
    expect(incluidos[0]).toMatchObject({ arquivadoEm: null, concluidos: 0, naoRealizados: 0 });

    // Pedir de novo não duplica; um oficial arquivado também conta como presente.
    await unidade.post(`/api/cursos/${incluidos[0]!.id}/arquivar`);
    expect((await unidade.post('/api/cursos/oficiais')).json<InclusaoDosCursosOficiais>().incluidos).toEqual([]);
    expect(titulos((await unidade.get('/api/cursos?situacao=todos')).json())).toEqual(
      CURSOS_OFICIAIS.map((curso) => curso.titulo),
    );
  });

  it('inclui só os oficiais que faltam (pelo título, sem diferença de maiúsculas)', async () => {
    const unidade = novaUnidade();
    await criarCurso(unidade, { titulo: CURSOS_OFICIAIS[4]!.titulo.toUpperCase(), categoria: 'digital' });
    const incluidos = (await unidade.post('/api/cursos/oficiais')).json<InclusaoDosCursosOficiais>().incluidos;
    expect(incluidos).toHaveLength(6);
    expect(titulos(incluidos)).not.toContain(CURSOS_OFICIAIS[4]!.titulo);
  });

  it('cria curso novo, edita, filtra por categoria, situação e busca', async () => {
    const unidade = novaUnidade();
    const criado = await criarCurso(unidade, { titulo: '  Vendas pelo celular ', categoria: 'digital' });
    expect(criado).toMatchObject({ titulo: 'Vendas pelo celular', categoria: 'digital', arquivadoEm: null });
    await criarCurso(unidade, { titulo: 'Plano de carreira 100%', categoria: 'carreira' });

    const editado = await unidade.patch(`/api/cursos/${criado.id}`, { categoria: 'negocio' });
    expect(editado.json<Curso>()).toMatchObject({ titulo: 'Vendas pelo celular', categoria: 'negocio' });
    expect((await unidade.get(`/api/cursos/${criado.id}`)).json<Curso>().categoria).toBe('negocio');

    expect(titulos((await unidade.get('/api/cursos?categoria=carreira')).json())).toEqual(['Plano de carreira 100%']);
    // Curingas do LIKE são texto: "%" acha só o título que tem "%".
    expect(titulos((await unidade.get('/api/cursos?busca=%25')).json())).toEqual(['Plano de carreira 100%']);
    expect(titulos((await unidade.get('/api/cursos?busca=celular')).json())).toEqual(['Vendas pelo celular']);
  });

  it('título repetido na unidade (mesmo arquivado ou com outras maiúsculas) dá 409', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Atendimento', categoria: 'digital' });
    await unidade.post(`/api/cursos/${curso.id}/arquivar`);
    const repetido = await unidade.post('/api/cursos', { titulo: 'ATENDIMENTO', categoria: 'inicio' });
    expect(repetido.status).toBe(409);
    expect(repetido.json()).toMatchObject({ codigo: 'CURSO_DUPLICADO' });

    const outro = await criarCurso(unidade, { titulo: 'Outro curso', categoria: 'inicio' });
    const renomeado = await unidade.patch(`/api/cursos/${outro.id}`, { titulo: 'atendimento' });
    expect(renomeado.status).toBe(409);
    expect(renomeado.json()).toMatchObject({ codigo: 'CURSO_DUPLICADO' });
  });

  it('recusa campos desconhecidos, categoria inválida, edição vazia e ID inválido', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Validação', categoria: 'digital' });
    for (const corpo of [
      { titulo: 'Curso', categoria: 'outra' },
      { titulo: 'X', categoria: 'digital' },
      { titulo: 'Curso', categoria: 'digital', unidadeId: randomUUID() },
    ]) {
      expect((await unidade.post('/api/cursos', corpo)).status, JSON.stringify(corpo)).toBe(400);
    }
    expect((await unidade.patch(`/api/cursos/${curso.id}`, {})).status).toBe(400);
    expect((await unidade.get('/api/cursos/nao-e-uuid')).status).toBe(400);
    expect((await unidade.get(`/api/cursos/${randomUUID()}`)).status).toBe(404);
    expect((await unidade.get('/api/cursos?situacao=ativas')).status).toBe(400);
  });

  it(`a unidade tem no máximo ${MAXIMO_DE_CURSOS_POR_UNIDADE} cursos, arquivados inclusive`, async () => {
    const unidade = novaUnidade();
    for (let n = 1; n <= MAXIMO_DE_CURSOS_POR_UNIDADE - 3; n++) {
      await criarCurso(unidade, { titulo: `Curso ${n}`, categoria: 'digital' });
    }
    // Faltam 3 vagas: os 7 oficiais não cabem, e nada é incluído pela metade.
    const oficiais = await unidade.post('/api/cursos/oficiais');
    expect(oficiais.status).toBe(409);
    expect(oficiais.json()).toMatchObject({ codigo: 'LIMITE_DE_CURSOS' });
    for (let n = 1; n <= 3; n++) await criarCurso(unidade, { titulo: `Último ${n}`, categoria: 'digital' });
    const passou = await unidade.post('/api/cursos', { titulo: 'Um a mais', categoria: 'digital' });
    expect(passou.status).toBe(409);
    expect(passou.json()).toMatchObject({ codigo: 'LIMITE_DE_CURSOS' });
    expect((await unidade.get('/api/cursos')).json<Curso[]>()).toHaveLength(MAXIMO_DE_CURSOS_POR_UNIDADE);
  });
});

describe('arquivamento', () => {
  it('arquivar tira do catálogo, deixa o curso somente leitura e é idempotente; desarquivar volta', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Temporário', categoria: 'inicio' });
    const consultora = randomUUID();
    await registrar(unidade, curso.id, consultora, { status: 'nao_realizado' });

    const arquivado = (await unidade.post(`/api/cursos/${curso.id}/arquivar`)).json<Curso>();
    expect(arquivado.arquivadoEm).not.toBeNull();
    const deNovo = await unidade.post(`/api/cursos/${curso.id}/arquivar`);
    expect(deNovo.status).toBe(200);
    expect(deNovo.json<Curso>().arquivadoEm).toBe(arquivado.arquivadoEm);

    expect(titulos((await unidade.get('/api/cursos')).json())).toEqual([]);
    expect(titulos((await unidade.get('/api/cursos?situacao=arquivados')).json())).toEqual(['Temporário']);
    for (const resposta of [
      await unidade.patch(`/api/cursos/${curso.id}`, { titulo: 'Mudado' }),
      await unidade.put(`/api/cursos/${curso.id}/registros/${consultora}`, { status: 'concluido' }),
    ]) {
      expect(resposta.status).toBe(409);
      expect(resposta.json()).toMatchObject({ codigo: 'CURSO_ARQUIVADO' });
    }
    // Os registros continuam e podem ser lidos.
    const registros = await unidade.get(`/api/cursos/${curso.id}/registros?consultoraIds=${consultora}`);
    expect(registros.json<RegistroDeCurso[]>().map((r) => r.status)).toEqual(['nao_realizado']);

    expect((await unidade.post(`/api/cursos/${curso.id}/desarquivar`)).json<Curso>().arquivadoEm).toBeNull();
    expect((await unidade.patch(`/api/cursos/${curso.id}`, { titulo: 'Mudado' })).status).toBe(200);
  });
});

describe('registro por consultora', () => {
  it('marcar o curso de uma consultora não altera as outras (critério do PDF)', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Primeiros passos', categoria: 'inicio' });
    const [ana, bia, carla] = [randomUUID(), randomUUID(), randomUUID()];
    const registro = await registrar(unidade, curso.id, ana, {
      status: 'concluido',
      concluidoEm: dia(-1),
      observacoes: '  Fez pelo aplicativo  ',
    });
    expect(registro).toMatchObject({
      cursoId: curso.id,
      consultoraId: ana,
      status: 'concluido',
      concluidoEm: dia(-1),
      observacoes: 'Fez pelo aplicativo',
    });
    await registrar(unidade, curso.id, bia, { status: 'nao_realizado' });

    const lidos = (
      await unidade.get(`/api/cursos/${curso.id}/registros?consultoraIds=${[ana, bia, carla].join(',')}`)
    ).json<RegistroDeCurso[]>();
    // Carla não tem registro: está "sem registro", e nada foi gravado para ela.
    expect(Object.fromEntries(lidos.map((r) => [r.consultoraId, r.status]))).toEqual({
      [ana]: 'concluido',
      [bia]: 'nao_realizado',
    });
    expect((await unidade.get(`/api/cursos/${curso.id}`)).json<Curso>()).toMatchObject({
      concluidos: 1,
      naoRealizados: 1,
    });
  });

  it('marcar de novo substitui o registro; sem data, a conclusão vale hoje; voltar a "sem registro" limpa a data', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Maquiagem', categoria: 'produtos' });
    const consultora = randomUUID();
    const primeiro = await registrar(unidade, curso.id, consultora, { status: 'concluido' });
    expect(primeiro.concluidoEm).toBe(hojeNoFuso());

    const segundo = await registrar(unidade, curso.id, consultora, { status: 'sem_registro', observacoes: 'Refazer' });
    expect(segundo).toMatchObject({
      id: primeiro.id,
      status: 'sem_registro',
      concluidoEm: null,
      observacoes: 'Refazer',
    });
    // PUT substitui tudo: sem observação, a anterior some.
    const terceiro = await registrar(unidade, curso.id, consultora, { status: 'nao_realizado' });
    expect(terceiro).toMatchObject({ id: primeiro.id, observacoes: null });
  });

  it('recusa conclusão no futuro, data em status sem conclusão, status desconhecido e IDs inválidos', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Validação do registro', categoria: 'digital' });
    const url = `/api/cursos/${curso.id}/registros/${randomUUID()}`;
    const futuro = await unidade.put(url, { status: 'concluido', concluidoEm: dia(1) });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    expect((await unidade.put(url, { status: 'nao_realizado', concluidoEm: dia(-1) })).status).toBe(400);
    expect((await unidade.put(url, { status: 'em_andamento' })).status).toBe(400);
    expect((await unidade.put(url, { status: 'concluido', consultoraId: randomUUID() })).status).toBe(400);
    expect((await unidade.put(`/api/cursos/${curso.id}/registros/x`, { status: 'concluido' })).status).toBe(400);
    expect(
      (await unidade.put(`/api/cursos/${randomUUID()}/registros/${randomUUID()}`, { status: 'concluido' })).status,
    ).toBe(404);
    expect((await unidade.get(`/api/cursos/${curso.id}/registros`)).status).toBe(400);
  });

  it('lista os registros de uma consultora em todos os cursos', async () => {
    const unidade = novaUnidade();
    const consultora = randomUUID();
    const [a, b] = [
      await criarCurso(unidade, { titulo: 'Curso A', categoria: 'digital' }),
      await criarCurso(unidade, { titulo: 'Curso B', categoria: 'carreira' }),
    ];
    await registrar(unidade, a.id, consultora, { status: 'concluido' });
    await registrar(unidade, b.id, consultora, { status: 'nao_realizado' });
    await registrar(unidade, b.id, randomUUID(), { status: 'concluido' });

    const registros = (await unidade.get(`/api/cursos/registros?consultoraId=${consultora}`)).json<RegistroDeCurso[]>();
    expect(Object.fromEntries(registros.map((r) => [r.cursoId, r.status]))).toEqual({
      [a.id]: 'concluido',
      [b.id]: 'nao_realizado',
    });
    expect((await unidade.get('/api/cursos/registros')).status).toBe(400);
  });

  it('duas marcações ao mesmo tempo para a mesma consultora: um registro só', async () => {
    const unidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Disputado', categoria: 'digital' });
    const consultora = randomUUID();
    const respostas = await Promise.all([
      unidade.put(`/api/cursos/${curso.id}/registros/${consultora}`, { status: 'concluido' }),
      unidade.put(`/api/cursos/${curso.id}/registros/${consultora}`, { status: 'nao_realizado' }),
    ]);
    expect(respostas.map((r) => r.status)).toEqual([200, 200]);
    const registros = (await unidade.get(`/api/cursos/registros?consultoraId=${consultora}`)).json<RegistroDeCurso[]>();
    expect(registros).toHaveLength(1);
  });
});

describe('resumo do painel', () => {
  it('conta os cursos ativos e as conclusões com data no mês', async () => {
    const unidade = novaUnidade();
    const [a, b] = [
      await criarCurso(unidade, { titulo: 'Ativo A', categoria: 'digital' }),
      await criarCurso(unidade, { titulo: 'Ativo B', categoria: 'digital' }),
    ];
    const arquivado = await criarCurso(unidade, { titulo: 'Arquivado', categoria: 'digital' });
    await registrar(unidade, a.id, randomUUID(), { status: 'concluido' });
    await registrar(unidade, b.id, randomUUID(), { status: 'concluido' });
    // 40 dias atrás é sempre antes do primeiro dia deste mês.
    await registrar(unidade, b.id, randomUUID(), { status: 'concluido', concluidoEm: dia(-40) });
    await registrar(unidade, a.id, randomUUID(), { status: 'nao_realizado' });
    await unidade.post(`/api/cursos/${arquivado.id}/arquivar`);

    expect((await unidade.get('/api/cursos/resumo')).json<ResumoDosCursos>()).toEqual({
      cursosAtivos: 2,
      concluidosNoMes: 2,
    });
  });
});

describe('isolamento e papéis', () => {
  it('curso de outra unidade não existe para quem está fora dela', async () => {
    const unidade = novaUnidade();
    const outraUnidade = novaUnidade();
    const curso = await criarCurso(unidade, { titulo: 'Só da unidade A', categoria: 'digital' });
    const consultora = randomUUID();
    await registrar(unidade, curso.id, consultora, { status: 'concluido' });

    expect((await outraUnidade.get(`/api/cursos/${curso.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/cursos/${curso.id}`, { titulo: 'Invadido' })).status).toBe(404);
    expect((await outraUnidade.post(`/api/cursos/${curso.id}/arquivar`)).status).toBe(404);
    expect(
      (await outraUnidade.put(`/api/cursos/${curso.id}/registros/${consultora}`, { status: 'sem_registro' })).status,
    ).toBe(404);
    expect((await outraUnidade.get(`/api/cursos/${curso.id}/registros?consultoraIds=${consultora}`)).status).toBe(404);
    expect((await outraUnidade.get(`/api/cursos/registros?consultoraId=${consultora}`)).json()).toEqual([]);
    expect((await outraUnidade.get('/api/cursos?situacao=todos')).json()).toEqual([]);
    // A outra unidade pode ter um curso com o mesmo título.
    await criarCurso(outraUnidade, { titulo: 'Só da unidade A', categoria: 'digital' });
    expect((await unidade.get(`/api/cursos/${curso.id}`)).json<Curso>().titulo).toBe('Só da unidade A');
  });

  it('administrador gere a Universidade MK; consultora não enxerga', async () => {
    const unidade = novaUnidade();
    const administrador = new Cliente(app, novoContexto('administrador', unidade.contexto.unidadeId));
    const curso = await criarCurso(administrador, { titulo: 'Criado pela administradora', categoria: 'lideranca' });
    expect((await administrador.post('/api/cursos/oficiais')).status).toBe(200);
    await registrar(administrador, curso.id, randomUUID(), { status: 'concluido' });
    expect((await administrador.get('/api/cursos/resumo')).status).toBe(200);

    const consultora = new Cliente(app, novoContexto('consultora', unidade.contexto.unidadeId));
    expect((await consultora.get('/api/cursos')).status).toBe(403);
    expect((await consultora.get('/api/cursos/resumo')).status).toBe(403);
    expect((await consultora.get(`/api/cursos/${curso.id}`)).status).toBe(403);
    expect((await consultora.get(`/api/cursos/registros?consultoraId=${randomUUID()}`)).status).toBe(403);
    expect((await consultora.post('/api/cursos', { titulo: 'Tentativa', categoria: 'digital' })).status).toBe(403);
    expect((await consultora.post('/api/cursos/oficiais')).status).toBe(403);
    expect(
      (await consultora.put(`/api/cursos/${curso.id}/registros/${randomUUID()}`, { status: 'concluido' })).status,
    ).toBe(403);
  });
});
