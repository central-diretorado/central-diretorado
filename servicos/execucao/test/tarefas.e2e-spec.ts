/**
 * Tarefas (tela 07): cadastro com padrões, responsável, vínculo, vencidas, conclusão e reabertura,
 * resumo do painel, isolamento entre unidades, papéis e alterações simultâneas.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { hojeNoFuso, type Pagina, type ResumoTarefas, type Tarefa } from '@central/contratos';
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

/** Data relativa a hoje (no fuso da unidade), em AAAA-MM-DD. */
function dia(deslocamento: number): string {
  const data = new Date(`${hojeNoFuso()}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + deslocamento);
  return data.toISOString().slice(0, 10);
}

async function criarTarefa(cliente: Cliente, dados: Record<string, unknown>): Promise<Tarefa> {
  const resposta = await cliente.post('/api/tarefas', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Tarefa>();
}

const titulos = (pagina: Pagina<Tarefa>) => pagina.itens.map((tarefa) => tarefa.titulo);

describe('cadastro', () => {
  it('cria com os padrões: prioridade média, pendente e responsável = quem criou', async () => {
    const criada = await criarTarefa(diretora, { titulo: '  Ligar para a Bruna  ' });
    expect(criada).toMatchObject({
      titulo: 'Ligar para a Bruna',
      descricao: null,
      prioridade: 'media',
      estado: 'pendente',
      prazo: null,
      vencida: false,
      responsavelId: diretora.contexto.usuarioId,
      vinculo: null,
      resultado: null,
      concluidaEm: null,
    });
    expect((await diretora.get(`/api/tarefas/${criada.id}`)).json<Tarefa>()).toEqual(criada);
  });

  it('aceita responsável explícito ou nenhum, e o filtro "minhas" usa a pessoa do token', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const outraPessoa = randomUUID();
    await criarTarefa(unidade, { titulo: 'Minha' });
    const deOutra = await criarTarefa(unidade, { titulo: 'De outra pessoa', responsavelId: outraPessoa });
    const semDono = await criarTarefa(unidade, { titulo: 'Sem responsável', responsavelId: null });
    expect(deOutra.responsavelId).toBe(outraPessoa);
    expect(semDono.responsavelId).toBeNull();

    expect(titulos((await unidade.get('/api/tarefas?responsavel=eu')).json())).toEqual(['Minha']);
    expect(titulos((await unidade.get(`/api/tarefas?responsavel=${outraPessoa}`)).json())).toEqual(['De outra pessoa']);
  });

  it('a responsável pode ser uma consultora sem login; informar uma responsável tira a outra', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const consultoraId = randomUUID();
    const acompanhante = unidade.contexto.usuarioId;
    const criada = await criarTarefa(unidade, {
      titulo: 'Montar lista de nomes',
      responsavelConsultoraId: consultoraId,
      acompanhanteId: acompanhante,
    });
    // Com a consultora como responsável, a tarefa não fica também com quem criou.
    expect(criada).toMatchObject({
      responsavelId: null,
      responsavelConsultoraId: consultoraId,
      acompanhanteId: acompanhante,
      aplicacaoDeRoteiroId: null,
    });

    const paraPessoa = await unidade.patch(`/api/tarefas/${criada.id}`, { responsavelId: acompanhante });
    expect(paraPessoa.json<Tarefa>()).toMatchObject({ responsavelId: acompanhante, responsavelConsultoraId: null });
    const paraConsultora = await unidade.patch(`/api/tarefas/${criada.id}`, { responsavelConsultoraId: consultoraId });
    expect(paraConsultora.json<Tarefa>()).toMatchObject({ responsavelId: null, responsavelConsultoraId: consultoraId });
    const semAcompanhante = await unidade.patch(`/api/tarefas/${criada.id}`, { acompanhanteId: null });
    expect(semAcompanhante.json<Tarefa>().acompanhanteId).toBeNull();

    const duas = await unidade.post('/api/tarefas', {
      titulo: 'Duas responsáveis',
      responsavelId: acompanhante,
      responsavelConsultoraId: consultoraId,
    });
    expect(duas.status).toBe(400);
    expect(
      (
        await unidade.patch(`/api/tarefas/${criada.id}`, {
          responsavelId: acompanhante,
          responsavelConsultoraId: consultoraId,
        })
      ).status,
    ).toBe(400);
  });

  it('edita campos, troca e remove o vínculo e filtra pelo vínculo', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const consultoraId = randomUUID();
    const criada = await criarTarefa(unidade, {
      titulo: 'Acompanhar o primeiro pedido',
      descricao: 'Ver se o kit chegou',
      prioridade: 'alta',
      prazo: dia(3),
      vinculo: { tipo: 'consultora', id: consultoraId },
    });
    expect(criada.vinculo).toEqual({ tipo: 'consultora', id: consultoraId });
    await criarTarefa(unidade, { titulo: 'Outra tarefa' });

    const doVinculo = (await unidade.get(`/api/tarefas?vinculoTipo=consultora&vinculoId=${consultoraId}`)).json<
      Pagina<Tarefa>
    >();
    expect(titulos(doVinculo)).toEqual(['Acompanhar o primeiro pedido']);

    const editada = await unidade.patch(`/api/tarefas/${criada.id}`, {
      estado: 'em_andamento',
      prioridade: 'baixa',
      descricao: null,
    });
    expect(editada.status, JSON.stringify(editada.corpo)).toBe(200);
    expect(editada.json<Tarefa>()).toMatchObject({
      estado: 'em_andamento',
      prioridade: 'baixa',
      descricao: null,
      // O que não foi enviado não muda.
      titulo: 'Acompanhar o primeiro pedido',
      prazo: dia(3),
      vinculo: { tipo: 'consultora', id: consultoraId },
    });

    const semVinculo = await unidade.patch(`/api/tarefas/${criada.id}`, { vinculo: null });
    expect(semVinculo.json<Tarefa>().vinculo).toBeNull();
  });

  it('recusa campos desconhecidos, dados inválidos e filtros incompletos', async () => {
    const recusas = [
      { titulo: 'x' },
      { titulo: 'Com unidade no corpo', unidadeId: randomUUID() },
      { titulo: 'Com autoria no corpo', criadoPor: randomUUID() },
      { titulo: 'Prioridade errada', prioridade: 'urgente' },
      { titulo: 'Já concluída', estado: 'concluida' },
      { titulo: 'Vínculo errado', vinculo: { tipo: 'cliente', id: randomUUID() } },
      { titulo: 'Vínculo sem ID', vinculo: { tipo: 'consultora' } },
      { titulo: 'Responsável inválido', responsavelId: 'maria' },
      { titulo: 'Prazo inválido', prazo: '31/12/2026' },
    ];
    for (const corpo of recusas) {
      const resposta = await diretora.post('/api/tarefas', corpo);
      expect(resposta.status, JSON.stringify(corpo)).toBe(400);
    }

    const criada = await criarTarefa(diretora, { titulo: 'Tarefa para editar' });
    expect((await diretora.patch(`/api/tarefas/${criada.id}`, {})).status).toBe(400);
    // Concluir tem rota própria (com resultado e data): não pelo PATCH.
    expect((await diretora.patch(`/api/tarefas/${criada.id}`, { estado: 'concluida' })).status).toBe(400);
    expect((await diretora.patch(`/api/tarefas/${criada.id}`, { resultado: 'Pulei a conclusão' })).status).toBe(400);

    expect((await diretora.get('/api/tarefas?vinculoTipo=consultora')).status).toBe(400);
    expect((await diretora.get('/api/tarefas?responsavel=maria')).status).toBe(400);
    expect((await diretora.get('/api/tarefas/nao-e-um-id')).status).toBe(400);
    expect((await diretora.get(`/api/tarefas/${randomUUID()}`)).status).toBe(404);
  });

  it('busca no título e na descrição, com curingas tratados como texto', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarTarefa(unidade, { titulo: 'Meta de 100% no mês' });
    await criarTarefa(unidade, { titulo: 'Reunião', descricao: 'Levar o material do evento' });
    await criarTarefa(unidade, { titulo: 'Outra coisa' });
    expect(titulos((await unidade.get('/api/tarefas?busca=100%25')).json())).toEqual(['Meta de 100% no mês']);
    expect(titulos((await unidade.get('/api/tarefas?busca=%25')).json())).toEqual(['Meta de 100% no mês']);
    expect(titulos((await unidade.get('/api/tarefas?busca=MATERIAL')).json())).toEqual(['Reunião']);

    const pagina = (await unidade.get('/api/tarefas?tamanhoPagina=1&pagina=2')).json<Pagina<Tarefa>>();
    expect(pagina).toMatchObject({ total: 3, pagina: 2, tamanhoPagina: 1 });
    expect(pagina.itens).toHaveLength(1);
  });
});

describe('vencidas e ordem da lista', () => {
  it('vencida = prazo antes de hoje com a tarefa aberta; vencidas primeiro, depois a prioridade', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const vencida = await criarTarefa(unidade, { titulo: 'Vencida', prazo: dia(-2), prioridade: 'baixa' });
    const hoje = await criarTarefa(unidade, { titulo: 'Vence hoje', prazo: dia(0), prioridade: 'baixa' });
    await criarTarefa(unidade, { titulo: 'Hoje e alta', prazo: dia(0), prioridade: 'alta' });
    await criarTarefa(unidade, { titulo: 'Sem prazo', prioridade: 'alta' });
    const concluida = await criarTarefa(unidade, { titulo: 'Concluída atrasada', prazo: dia(-5) });
    await unidade.post(`/api/tarefas/${concluida.id}/conclusao`, {});

    expect(vencida.vencida).toBe(true);
    expect(hoje.vencida).toBe(false);
    expect(titulos((await unidade.get('/api/tarefas?vencidas=true')).json())).toEqual(['Vencida']);
    // Abertas (padrão): a vencida no topo, prazos iguais pela prioridade e as sem prazo no fim.
    expect(titulos((await unidade.get('/api/tarefas')).json())).toEqual([
      'Vencida',
      'Hoje e alta',
      'Vence hoje',
      'Sem prazo',
    ]);
    const concluidaLida = (await unidade.get(`/api/tarefas/${concluida.id}`)).json<Tarefa>();
    expect(concluidaLida.vencida).toBe(false);
  });

  it('ordena pelo cabeçalho: título, prazo e prioridade (alta primeiro no crescente), com a ordem de sempre no empate', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarTarefa(unidade, { titulo: 'Bolsa', prazo: dia(3), prioridade: 'baixa' });
    await criarTarefa(unidade, { titulo: 'Amostra', prazo: dia(1), prioridade: 'media' });
    await criarTarefa(unidade, { titulo: 'Catálogo', prioridade: 'alta' });
    await criarTarefa(unidade, { titulo: 'Demonstração', prazo: dia(1), prioridade: 'alta' });
    await criarTarefa(unidade, { titulo: 'Entrega', prazo: dia(5), prioridade: 'media' });
    const lista = async (consulta: string) => titulos((await unidade.get(`/api/tarefas?${consulta}`)).json());

    expect(await lista('ordenarPor=titulo')).toEqual(['Amostra', 'Bolsa', 'Catálogo', 'Demonstração', 'Entrega']);
    expect(await lista('ordenarPor=titulo&sentido=decrescente')).toEqual([
      'Entrega',
      'Demonstração',
      'Catálogo',
      'Bolsa',
      'Amostra',
    ]);
    // Sem prazo fica no fim também no decrescente.
    expect(await lista('ordenarPor=prazo&sentido=decrescente')).toEqual([
      'Entrega',
      'Bolsa',
      'Demonstração',
      'Amostra',
      'Catálogo',
    ]);
    expect(await lista('ordenarPor=prioridade')).toEqual(['Demonstração', 'Catálogo', 'Amostra', 'Entrega', 'Bolsa']);
    expect(await lista('ordenarPor=prioridade&sentido=decrescente')).toEqual([
      'Bolsa',
      'Amostra',
      'Entrega',
      'Demonstração',
      'Catálogo',
    ]);
    expect((await unidade.get('/api/tarefas?ordenarPor=estado')).status).toBe(400);
  });

  it('filtra por estado: abertas (padrão), um estado específico ou todas', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarTarefa(unidade, { titulo: 'Pendente' });
    await criarTarefa(unidade, { titulo: 'Em espera', estado: 'em_espera' });
    const cancelada = await criarTarefa(unidade, { titulo: 'Cancelada' });
    await unidade.patch(`/api/tarefas/${cancelada.id}`, { estado: 'cancelada' });
    const concluida = await criarTarefa(unidade, { titulo: 'Concluída' });
    await unidade.post(`/api/tarefas/${concluida.id}/conclusao`, {});

    const ordenados = (pagina: Pagina<Tarefa>) => titulos(pagina).sort((a, b) => a.localeCompare(b));
    expect(ordenados((await unidade.get('/api/tarefas')).json())).toEqual(['Em espera', 'Pendente']);
    expect(titulos((await unidade.get('/api/tarefas?estado=cancelada')).json())).toEqual(['Cancelada']);
    expect(titulos((await unidade.get('/api/tarefas?estado=em_espera')).json())).toEqual(['Em espera']);
    expect((await unidade.get('/api/tarefas?estado=todas')).json<Pagina<Tarefa>>().total).toBe(4);
    expect((await unidade.get('/api/tarefas?estado=perdida')).status).toBe(400);
  });
});

describe('conclusão e reabertura', () => {
  it('conclui com resultado e data, fica somente leitura e volta a pendente ao reabrir', async () => {
    const criada = await criarTarefa(diretora, { titulo: 'Fechar o pedido do mês', prazo: dia(-1) });
    const concluida = await diretora.post(`/api/tarefas/${criada.id}/conclusao`, {
      resultado: '  Pedido enviado  ',
      concluidaEm: dia(-1),
    });
    expect(concluida.status, JSON.stringify(concluida.corpo)).toBe(200);
    expect(concluida.json<Tarefa>()).toMatchObject({
      estado: 'concluida',
      resultado: 'Pedido enviado',
      concluidaEm: dia(-1),
      vencida: false,
    });

    // Concluída é somente leitura: nem edição, nem outra conclusão.
    const edicao = await diretora.patch(`/api/tarefas/${criada.id}`, { titulo: 'Outro título' });
    expect(edicao.status).toBe(409);
    expect(edicao.json()).toMatchObject({
      codigo: 'TAREFA_ENCERRADA',
      detail: 'Esta tarefa está concluída. Reabra para alterá-la.',
    });
    expect((await diretora.post(`/api/tarefas/${criada.id}/conclusao`, {})).status).toBe(409);

    const reaberta = await diretora.post(`/api/tarefas/${criada.id}/reabertura`);
    expect(reaberta.status).toBe(200);
    expect(reaberta.json<Tarefa>()).toMatchObject({
      estado: 'pendente',
      resultado: null,
      concluidaEm: null,
      vencida: true,
    });
    // Reabrir de novo não muda nada.
    expect((await diretora.post(`/api/tarefas/${criada.id}/reabertura`)).json<Tarefa>().estado).toBe('pendente');
    expect((await diretora.patch(`/api/tarefas/${criada.id}`, { titulo: 'Outro título' })).status).toBe(200);
  });

  it('sem data, a conclusão vale hoje; data no futuro é recusada', async () => {
    const criada = await criarTarefa(diretora, { titulo: 'Enviar o convite' });
    const futuro = await diretora.post(`/api/tarefas/${criada.id}/conclusao`, { concluidaEm: dia(1) });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({
      codigo: 'DATA_NO_FUTURO',
      erros: [{ campo: 'concluidaEm', mensagem: 'Use a data de hoje ou uma data passada.' }],
    });
    expect((await diretora.post(`/api/tarefas/${criada.id}/conclusao`, { concluidaEm: '2026-02-30' })).status).toBe(
      400,
    );

    const concluida = (await diretora.post(`/api/tarefas/${criada.id}/conclusao`, {})).json<Tarefa>();
    expect(concluida).toMatchObject({ estado: 'concluida', concluidaEm: hojeNoFuso(), resultado: null });
  });

  it('cancelada também é somente leitura até ser reaberta', async () => {
    const criada = await criarTarefa(diretora, { titulo: 'Evento que não vai acontecer' });
    const cancelada = await diretora.patch(`/api/tarefas/${criada.id}`, { estado: 'cancelada' });
    expect(cancelada.json<Tarefa>().estado).toBe('cancelada');
    const edicao = await diretora.patch(`/api/tarefas/${criada.id}`, { prioridade: 'alta' });
    expect(edicao.status).toBe(409);
    expect(edicao.json()).toMatchObject({ detail: 'Esta tarefa está cancelada. Reabra para alterá-la.' });
    expect((await diretora.post(`/api/tarefas/${criada.id}/conclusao`, {})).status).toBe(409);
    expect((await diretora.post(`/api/tarefas/${criada.id}/reabertura`)).json<Tarefa>().estado).toBe('pendente');
  });

  it('duas conclusões ao mesmo tempo: exatamente uma vence', async () => {
    const criada = await criarTarefa(diretora, { titulo: 'Disputada' });
    const respostas = await Promise.all([
      diretora.post(`/api/tarefas/${criada.id}/conclusao`, { resultado: 'Primeira' }),
      diretora.post(`/api/tarefas/${criada.id}/conclusao`, { resultado: 'Segunda' }),
    ]);
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
  });
});

describe('resumo do painel', () => {
  it('conta abertas, vencidas, as que vencem hoje e as concluídas no mês', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarTarefa(unidade, { titulo: 'Vencida', prazo: dia(-2) });
    await criarTarefa(unidade, { titulo: 'Vence hoje', prazo: dia(0), estado: 'em_andamento' });
    await criarTarefa(unidade, { titulo: 'Sem prazo' });
    const noMes = await criarTarefa(unidade, { titulo: 'Concluída hoje' });
    await unidade.post(`/api/tarefas/${noMes.id}/conclusao`, {});
    // 40 dias atrás é sempre antes do primeiro dia deste mês.
    const antiga = await criarTarefa(unidade, { titulo: 'Concluída há tempo' });
    await unidade.post(`/api/tarefas/${antiga.id}/conclusao`, { concluidaEm: dia(-40) });
    const cancelada = await criarTarefa(unidade, { titulo: 'Cancelada', prazo: dia(-3) });
    await unidade.patch(`/api/tarefas/${cancelada.id}`, { estado: 'cancelada' });

    const resumo = (await unidade.get('/api/tarefas/resumo')).json<ResumoTarefas>();
    expect(resumo).toMatchObject({ abertas: 3, vencidas: 1, vencemHoje: 1, concluidasNoMes: 1 });
    expect(resumo.porEstado).toEqual([
      { estado: 'cancelada', quantidade: 1 },
      { estado: 'concluida', quantidade: 2 },
      { estado: 'em_andamento', quantidade: 1 },
      { estado: 'pendente', quantidade: 2 },
    ]);
  });
});

describe('isolamento e papéis', () => {
  it('tarefa de outra unidade não existe para quem está fora dela', async () => {
    const criada = await criarTarefa(diretora, { titulo: 'Só da unidade A' });
    expect((await outraUnidade.get(`/api/tarefas/${criada.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/tarefas/${criada.id}`, { titulo: 'Invadida' })).status).toBe(404);
    expect((await outraUnidade.post(`/api/tarefas/${criada.id}/conclusao`, {})).status).toBe(404);
    expect((await outraUnidade.post(`/api/tarefas/${criada.id}/reabertura`)).status).toBe(404);
    expect((await outraUnidade.get('/api/tarefas?busca=unidade A&estado=todas')).json<Pagina<Tarefa>>().total).toBe(0);
    expect((await diretora.get(`/api/tarefas/${criada.id}`)).json<Tarefa>().titulo).toBe('Só da unidade A');
  });

  it('administrador gere as tarefas; consultora não enxerga', async () => {
    const administrador = new Cliente(app, novoContexto('administrador', diretora.contexto.unidadeId));
    const criada = await criarTarefa(administrador, { titulo: 'Criada pela administradora' });
    expect(criada.responsavelId).toBe(administrador.contexto.usuarioId);
    expect((await administrador.post(`/api/tarefas/${criada.id}/conclusao`, {})).status).toBe(200);
    expect((await administrador.get('/api/tarefas/resumo')).status).toBe(200);

    const consultora = new Cliente(app, novoContexto('consultora', diretora.contexto.unidadeId));
    expect((await consultora.get('/api/tarefas')).status).toBe(403);
    expect((await consultora.get('/api/tarefas/resumo')).status).toBe(403);
    expect((await consultora.get(`/api/tarefas/${criada.id}`)).status).toBe(403);
    expect((await consultora.post('/api/tarefas', { titulo: 'Tentativa' })).status).toBe(403);
    expect((await consultora.post(`/api/tarefas/${criada.id}/reabertura`)).status).toBe(403);
  });
});
