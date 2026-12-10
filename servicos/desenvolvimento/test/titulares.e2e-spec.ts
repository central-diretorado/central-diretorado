/**
 * Exportação dos dados de uma titular (ADR 0032): registros de curso e planos individuais da consultora, com o título
 * do curso e o nome da trilha, só para a diretora, sem dados de outra unidade e sem cache.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  ASSUNTOS_POR_SERVICO,
  type Curso,
  type ExportacaoDoServico,
  exportacaoDoServicoSchema,
  type Trilha,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirDesenvolvimento } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;

beforeAll(async () => {
  app = await subirDesenvolvimento();
  diretora = new Cliente(app, novoContexto('diretora'));
});

afterAll(async () => {
  await app?.close();
});

async function exportar(cliente: Cliente, consulta: string): Promise<ExportacaoDoServico> {
  const resposta = await cliente.get(`/api/titulares/desenvolvimento/dados?${consulta}`);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  expect(resposta.cabecalhos['cache-control']).toBe('no-store');
  return exportacaoDoServicoSchema.parse(resposta.corpo);
}

function registrosDe(exportacao: ExportacaoDoServico, assunto: string) {
  const encontrada = exportacao.secoes.find((item) => item.assunto === assunto);
  expect(encontrada, assunto).toBeDefined();
  return encontrada!.registros;
}

let sequencia = 0;

/** Curso e trilha novos a cada chamada: título e nome são únicos na unidade. */
async function prepararConsultora(cliente: Cliente, consultoraId: string): Promise<{ curso: Curso; trilha: Trilha }> {
  sequencia += 1;
  const criado = await cliente.post('/api/cursos', {
    titulo: `Atendimento pelo celular ${sequencia}`,
    categoria: 'digital',
  });
  expect(criado.status, JSON.stringify(criado.corpo)).toBe(201);
  const curso = criado.json<Curso>();
  const registro = await cliente.put(`/api/cursos/${curso.id}/registros/${consultoraId}`, {
    status: 'concluido',
    observacoes: 'Concluiu com a turma de dezembro',
  });
  expect(registro.status, JSON.stringify(registro.corpo)).toBe(200);

  const criada = await cliente.post('/api/trilhas', { nome: `Primeiros 30 dias ${sequencia}` });
  expect(criada.status, JSON.stringify(criada.corpo)).toBe(201);
  const comEtapa = await cliente.post(`/api/trilhas/${criada.json<Trilha>().id}/etapas`, { tema: 'Dia 1' });
  expect(comEtapa.status, JSON.stringify(comEtapa.corpo)).toBe(200);
  const trilha = comEtapa.json<Trilha>();
  const plano = await cliente.post('/api/trilhas/planos', {
    consultoraId,
    trilhaId: trilha.id,
    objetivo: 'Qualificação até dezembro',
  });
  expect(plano.status, JSON.stringify(plano.corpo)).toBe(201);
  return { curso, trilha };
}

describe('exportação do desenvolvimento', () => {
  it('traz os registros de curso e os planos da consultora, com o curso e a trilha pelo nome', async () => {
    const consultoraId = randomUUID();
    const { curso, trilha } = await prepararConsultora(diretora, consultoraId);
    await prepararConsultora(diretora, randomUUID());

    const exportacao = await exportar(diretora, `consultoraId=${consultoraId}`);

    expect(exportacao.servico).toBe('desenvolvimento');
    expect(exportacao.secoes.map((item) => item.assunto)).toEqual([...ASSUNTOS_POR_SERVICO.desenvolvimento]);
    const [registro, ...outrosRegistros] = registrosDe(exportacao, 'registros_de_curso');
    expect(outrosRegistros).toEqual([]);
    expect(registro?.dados).toMatchObject({
      consultoraId,
      cursoTitulo: curso.titulo,
      status: 'concluido',
      observacoes: 'Concluiu com a turma de dezembro',
    });
    expect(registro?.historico[0]?.operacao).toBe('INSERT');
    const [plano, ...outrosPlanos] = registrosDe(exportacao, 'planos_individuais');
    expect(outrosPlanos).toEqual([]);
    expect(plano?.dados).toMatchObject({ consultoraId, trilhaNome: trilha.nome });
    expect(plano?.dados).not.toHaveProperty('unidadeId');
  });

  it('sem o ID da consultora, as seções vêm vazias (o desenvolvimento só guarda dados de consultoras)', async () => {
    const exportacao = await exportar(diretora, `clienteId=${randomUUID()}`);
    expect(exportacao.secoes.every((item) => item.registros.length === 0)).toBe(true);
  });
});

describe('recusas', () => {
  it('ID de outra unidade não acha nada', async () => {
    const consultoraId = randomUUID();
    await prepararConsultora(diretora, consultoraId);
    const outraUnidade = new Cliente(app, novoContexto('diretora'));

    const exportacao = await exportar(outraUnidade, `consultoraId=${consultoraId}`);

    expect(exportacao.secoes.every((item) => item.registros.length === 0)).toBe(true);
  });

  it('só a diretora exporta: administrador(a) e consultora recebem 403', async () => {
    for (const papel of ['administrador', 'consultora']) {
      const cliente = new Cliente(app, novoContexto(papel, diretora.contexto.unidadeId));
      const resposta = await cliente.get(`/api/titulares/desenvolvimento/dados?consultoraId=${randomUUID()}`);
      expect(resposta.status, papel).toBe(403);
    }
  });

  it('sem token: 401', async () => {
    const url = `/api/titulares/desenvolvimento/dados?consultoraId=${randomUUID()}`;
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
  });

  it('valida a consulta: ao menos um ID, IDs válidos e nenhum parâmetro desconhecido', async () => {
    for (const consulta of ['', 'consultoraId=abc', `consultoraId=${randomUUID()}&cursoId=${randomUUID()}`]) {
      const resposta = await diretora.get(`/api/titulares/desenvolvimento/dados?${consulta}`);
      expect(resposta.status, consulta).toBe(400);
    }
  });
});
