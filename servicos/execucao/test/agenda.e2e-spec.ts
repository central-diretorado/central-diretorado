/**
 * Agenda (tela 08): cadastro com padrões, horário, período e ordem, filtros, vínculo, cancelamento e
 * reativação, alterações simultâneas, isolamento entre unidades e papéis.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Compromisso, Pagina } from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirExecucao } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;
let outraUnidade: Cliente;

beforeAll(async () => {
  app = await subirExecucao();
  diretora = new Cliente(app, novoContexto('diretora'));
  outraUnidade = new Cliente(app, novoContexto('diretora'));
});

afterAll(async () => {
  await app?.close();
});

async function criarCompromisso(cliente: Cliente, dados: Record<string, unknown>): Promise<Compromisso> {
  const resposta = await cliente.post('/api/agenda', { tipo: 'reuniao', data: '2026-12-10', ...dados });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Compromisso>();
}

async function listar(cliente: Cliente, consulta: string): Promise<Pagina<Compromisso>> {
  const resposta = await cliente.get(`/api/agenda?${consulta}`);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<Pagina<Compromisso>>();
}

const titulos = (pagina: Pagina<Compromisso>) => pagina.itens.map((compromisso) => compromisso.titulo);

describe('cadastro', () => {
  it('cria agendado, de quem criou, com o horário em HH:MM e os textos normalizados', async () => {
    const criado = await criarCompromisso(diretora, {
      titulo: '  Entrevista com a Bruna ',
      tipo: 'entrevista_de_inicio',
      horaInicio: '14:00',
      horaFim: '15:30',
      local: ' Escritório da unidade ',
      descricao: '  ',
    });
    expect(criado).toMatchObject({
      titulo: 'Entrevista com a Bruna',
      tipo: 'entrevista_de_inicio',
      estado: 'agendado',
      data: '2026-12-10',
      horaInicio: '14:00',
      horaFim: '15:30',
      local: 'Escritório da unidade',
      descricao: null,
      responsavelId: diretora.contexto.usuarioId,
      vinculo: null,
    });
    expect((await diretora.get(`/api/agenda/${criado.id}`)).json<Compromisso>()).toEqual(criado);
  });

  it('aceita compromisso sem horário, responsável explícito ou nenhum, e vínculo', async () => {
    const outraPessoa = randomUUID();
    const potencialId = randomUUID();
    const semHorario = await criarCompromisso(diretora, { titulo: 'Treinamento de produtos', tipo: 'treinamento' });
    const deOutra = await criarCompromisso(diretora, { titulo: 'Retorno', responsavelId: outraPessoa });
    const semDono = await criarCompromisso(diretora, {
      titulo: 'Apresentação',
      tipo: 'apresentacao',
      responsavelId: null,
      vinculo: { tipo: 'potencial', id: potencialId },
    });
    expect(semHorario).toMatchObject({ horaInicio: null, horaFim: null });
    expect(deOutra.responsavelId).toBe(outraPessoa);
    expect(semDono).toMatchObject({ responsavelId: null, vinculo: { tipo: 'potencial', id: potencialId } });
  });

  it('recusa campos desconhecidos, dados inválidos, horário incoerente e filtros incompletos', async () => {
    const recusas = [
      { titulo: 'x' },
      { titulo: 'Tipo errado', tipo: 'festa' },
      { titulo: 'Data errada', data: '10/12/2026' },
      { titulo: 'Data inexistente', data: '2026-02-30' },
      { titulo: 'Ano digitado errado', data: '0202-12-10' },
      { titulo: 'Hora errada', horaInicio: '9h' },
      { titulo: 'Término sem início', horaFim: '10:00' },
      { titulo: 'Término antes do início', horaInicio: '10:00', horaFim: '09:00' },
      { titulo: 'Já cancelado', estado: 'cancelado' },
      { titulo: 'Com unidade no corpo', unidadeId: randomUUID() },
      { titulo: 'Com autoria no corpo', criadoPor: randomUUID() },
      { titulo: 'Vínculo errado', vinculo: { tipo: 'cliente', id: randomUUID() } },
      { titulo: 'Responsável inválido', responsavelId: 'maria' },
    ];
    for (const corpo of recusas) {
      const resposta = await diretora.post('/api/agenda', { tipo: 'reuniao', data: '2026-12-10', ...corpo });
      expect(resposta.status, JSON.stringify(corpo)).toBe(400);
    }
    expect((await diretora.post('/api/agenda', { titulo: 'Sem tipo nem data' })).status).toBe(400);

    const criado = await criarCompromisso(diretora, { titulo: 'Para editar', horaInicio: '09:00' });
    expect((await diretora.patch(`/api/agenda/${criado.id}`, {})).status).toBe(400);
    // Início e término vão juntos na edição: só um deles poderia deixar o término antes do início guardado.
    expect((await diretora.patch(`/api/agenda/${criado.id}`, { horaInicio: '11:00' })).status).toBe(400);
    expect((await diretora.patch(`/api/agenda/${criado.id}`, { horaInicio: '11:00', horaFim: '10:00' })).status).toBe(
      400,
    );

    expect((await diretora.get('/api/agenda?de=2026-12-31&ate=2026-12-01')).status).toBe(400);
    // Ano que o banco recusaria (0000): para na validação, sem virar erro 500.
    expect((await diretora.get('/api/agenda?de=0000-12-31')).status).toBe(400);
    expect((await diretora.get('/api/agenda?vinculoTipo=consultora')).status).toBe(400);
    expect((await diretora.get('/api/agenda?tamanhoPagina=101')).status).toBe(400);
    expect((await diretora.get('/api/agenda/nao-e-um-id')).status).toBe(400);
    expect((await diretora.get(`/api/agenda/${randomUUID()}`)).status).toBe(404);
  });

  it('edita só o que veio: remarca dia e horário, tira o horário, troca e remove o vínculo', async () => {
    const consultoraId = randomUUID();
    const criado = await criarCompromisso(diretora, {
      titulo: 'Reunião de equipe',
      horaInicio: '19:00',
      horaFim: '21:00',
      vinculo: { tipo: 'consultora', id: consultoraId },
    });
    const remarcado = await diretora.patch(`/api/agenda/${criado.id}`, {
      data: '2026-12-11',
      horaInicio: '18:30',
      horaFim: '20:00',
    });
    expect(remarcado.status, JSON.stringify(remarcado.corpo)).toBe(200);
    expect(remarcado.json<Compromisso>()).toMatchObject({
      data: '2026-12-11',
      horaInicio: '18:30',
      horaFim: '20:00',
      // O que não foi enviado não muda.
      titulo: 'Reunião de equipe',
      vinculo: { tipo: 'consultora', id: consultoraId },
    });

    const semHorario = await diretora.patch(`/api/agenda/${criado.id}`, { horaInicio: null, horaFim: null });
    expect(semHorario.json<Compromisso>()).toMatchObject({ horaInicio: null, horaFim: null });
    const semVinculo = await diretora.patch(`/api/agenda/${criado.id}`, { vinculo: null });
    expect(semVinculo.json<Compromisso>().vinculo).toBeNull();
  });
});

describe('período, ordem e filtros', () => {
  it('lista o período com os dois dias incluídos: no dia, os sem horário primeiro, depois pela hora', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarCompromisso(unidade, { titulo: 'Fora, antes', data: '2026-11-30' });
    await criarCompromisso(unidade, { titulo: 'Tarde', data: '2026-12-01', horaInicio: '15:00' });
    await criarCompromisso(unidade, { titulo: 'Manhã', data: '2026-12-01', horaInicio: '09:00', horaFim: '10:00' });
    await criarCompromisso(unidade, { titulo: 'Dia todo', data: '2026-12-01' });
    await criarCompromisso(unidade, { titulo: 'Último dia', data: '2026-12-07', horaInicio: '08:00' });
    await criarCompromisso(unidade, { titulo: 'Fora, depois', data: '2026-12-08' });

    expect(titulos(await listar(unidade, 'de=2026-12-01&ate=2026-12-07'))).toEqual([
      'Dia todo',
      'Manhã',
      'Tarde',
      'Último dia',
    ]);
    // Decrescente: o histórico, do mais recente para trás.
    expect(titulos(await listar(unidade, 'de=2026-12-01&ate=2026-12-07&ordem=decrescente'))).toEqual([
      'Último dia',
      'Tarde',
      'Manhã',
      'Dia todo',
    ]);
    expect(titulos(await listar(unidade, 'de=2026-12-08'))).toEqual(['Fora, depois']);
    expect(titulos(await listar(unidade, 'ate=2026-11-30'))).toEqual(['Fora, antes']);

    const pagina = await listar(unidade, 'tamanhoPagina=2&pagina=2');
    expect(pagina).toMatchObject({ total: 6, pagina: 2, tamanhoPagina: 2 });
    expect(titulos(pagina)).toEqual(['Manhã', 'Tarde']);
  });

  it('filtra por tipo, por responsável ("eu" é a pessoa do token) e por vínculo', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const consultoraId = randomUUID();
    await criarCompromisso(unidade, { titulo: 'Minha reunião' });
    await criarCompromisso(unidade, {
      titulo: 'Retorno da Ana',
      tipo: 'retorno',
      responsavelId: randomUUID(),
      vinculo: { tipo: 'consultora', id: consultoraId },
    });
    await criarCompromisso(unidade, { titulo: 'Retorno de outra', tipo: 'retorno', responsavelId: null });

    expect(titulos(await listar(unidade, 'responsavel=eu'))).toEqual(['Minha reunião']);
    expect(titulos(await listar(unidade, 'tipo=retorno')).sort()).toEqual(['Retorno da Ana', 'Retorno de outra']);
    expect(titulos(await listar(unidade, `vinculoTipo=consultora&vinculoId=${consultoraId}`))).toEqual([
      'Retorno da Ana',
    ]);
    expect((await listar(unidade, `vinculoTipo=potencial&vinculoId=${consultoraId}`)).total).toBe(0);
  });
});

describe('cancelamento e reativação', () => {
  it('cancelado sai da agenda, fica somente leitura e volta ao ser reativado', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const criado = await criarCompromisso(unidade, { titulo: 'Apresentação para a Carla', tipo: 'apresentacao' });

    const cancelado = await unidade.patch(`/api/agenda/${criado.id}`, { estado: 'cancelado' });
    expect(cancelado.status).toBe(200);
    expect(cancelado.json<Compromisso>().estado).toBe('cancelado');
    expect((await listar(unidade, '')).total).toBe(0);
    expect(titulos(await listar(unidade, 'estado=cancelado'))).toEqual(['Apresentação para a Carla']);
    expect((await listar(unidade, 'estado=todos')).total).toBe(1);

    const edicao = await unidade.patch(`/api/agenda/${criado.id}`, { titulo: 'Outro título' });
    expect(edicao.status).toBe(409);
    expect(edicao.json()).toMatchObject({
      codigo: 'COMPROMISSO_CANCELADO',
      detail: 'Este compromisso está cancelado. Reative para alterá-lo.',
    });

    const reativado = await unidade.post(`/api/agenda/${criado.id}/reativacao`);
    expect(reativado.status).toBe(200);
    expect(reativado.json<Compromisso>().estado).toBe('agendado');
    // Reativar de novo não muda nada.
    expect((await unidade.post(`/api/agenda/${criado.id}/reativacao`)).json<Compromisso>().estado).toBe('agendado');
    expect((await unidade.patch(`/api/agenda/${criado.id}`, { titulo: 'Outro título' })).status).toBe(200);
  });

  it('dois cancelamentos ao mesmo tempo: a linha fica bloqueada e o segundo encontra o compromisso cancelado', async () => {
    const criado = await criarCompromisso(diretora, { titulo: 'Disputado' });
    const respostas = await Promise.all([
      diretora.patch(`/api/agenda/${criado.id}`, { estado: 'cancelado' }),
      diretora.patch(`/api/agenda/${criado.id}`, { estado: 'cancelado' }),
    ]);
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
  });
});

describe('isolamento e papéis', () => {
  it('compromisso de outra unidade não existe para quem está fora dela', async () => {
    const criado = await criarCompromisso(diretora, { titulo: 'Só da unidade A' });
    expect((await outraUnidade.get(`/api/agenda/${criado.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/agenda/${criado.id}`, { titulo: 'Invadido' })).status).toBe(404);
    expect((await outraUnidade.post(`/api/agenda/${criado.id}/reativacao`)).status).toBe(404);
    expect((await listar(outraUnidade, 'estado=todos')).total).toBe(0);
    expect((await diretora.get(`/api/agenda/${criado.id}`)).json<Compromisso>().titulo).toBe('Só da unidade A');
  });

  it('administrador gere a agenda; consultora não enxerga', async () => {
    const administrador = new Cliente(app, novoContexto('administrador', diretora.contexto.unidadeId));
    const criado = await criarCompromisso(administrador, { titulo: 'Criado pela administradora' });
    expect(criado.responsavelId).toBe(administrador.contexto.usuarioId);
    expect((await administrador.patch(`/api/agenda/${criado.id}`, { estado: 'cancelado' })).status).toBe(200);
    expect((await administrador.post(`/api/agenda/${criado.id}/reativacao`)).status).toBe(200);

    const consultora = new Cliente(app, novoContexto('consultora', diretora.contexto.unidadeId));
    expect((await consultora.get('/api/agenda')).status).toBe(403);
    expect((await consultora.get(`/api/agenda/${criado.id}`)).status).toBe(403);
    expect(
      (await consultora.post('/api/agenda', { titulo: 'Tentativa', tipo: 'reuniao', data: '2026-12-10' })).status,
    ).toBe(403);
    expect((await consultora.patch(`/api/agenda/${criado.id}`, { titulo: 'Tentativa' })).status).toBe(403);
    expect((await consultora.post(`/api/agenda/${criado.id}/reativacao`)).status).toBe(403);
  });
});
