/**
 * Exportação dos dados de uma titular (ADR 0032): tarefas e compromissos pelo vínculo, a ficha da cliente e todos os
 * registros de consentimento (concessões e revogações), só para a diretora, sem dados de outra unidade e sem cache.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  ASSUNTOS_POR_SERVICO,
  type Cliente as FichaDaCliente,
  type ExportacaoDoServico,
  exportacaoDoServicoSchema,
  hojeNoFuso,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirExecucao } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;

beforeAll(async () => {
  app = await subirExecucao();
  diretora = new Cliente(app, novoContexto('diretora'));
  const configurada = await diretora.put('/api/clientes/configuracao', { nomeDaConsultora: 'Consultora Exemplo' });
  if (configurada.status !== 200) throw new Error(`Configuração de clientes não gravada: ${configurada.status}`);
});

afterAll(async () => {
  await app?.close();
});

async function exportar(cliente: Cliente, consulta: string): Promise<ExportacaoDoServico> {
  const resposta = await cliente.get(`/api/titulares/execucao/dados?${consulta}`);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  expect(resposta.cabecalhos['cache-control']).toBe('no-store');
  return exportacaoDoServicoSchema.parse(resposta.corpo);
}

function registrosDe(exportacao: ExportacaoDoServico, assunto: string) {
  const encontrada = exportacao.secoes.find((item) => item.assunto === assunto);
  expect(encontrada, assunto).toBeDefined();
  return encontrada!.registros;
}

async function criar(url: string, corpo: Record<string, unknown>): Promise<string> {
  const resposta = await diretora.post(url, corpo);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<{ id: string }>().id;
}

/** Uma compra de 2 batons (R$ 49,90 cada, custo de R$ 25,00) para a cliente. */
async function comprar(clienteId: string): Promise<string> {
  const produtoId = await criar('/api/produtos', {
    nome: `Batom ${randomUUID().slice(0, 8)}`,
    precoEmCentavos: 4990,
    custoEmCentavos: 2500,
  });
  const itens = [{ produtoId, quantidade: 2, precoUnitarioEmCentavos: 4990, custoUnitarioEmCentavos: 2500 }];
  return criar('/api/vendas', { clienteId, data: hojeNoFuso(), itens });
}

async function novaCliente(nome: string): Promise<FichaDaCliente> {
  const criada = await diretora.post('/api/clientes', { nome, maioridadeConfirmada: true });
  expect(criada.status, JSON.stringify(criada.corpo)).toBe(201);
  return criada.json<FichaDaCliente>();
}

describe('exportação da execução', () => {
  it('traz as tarefas e os compromissos ligados à consultora e ao potencial, e nada dos outros', async () => {
    const consultoraId = randomUUID();
    const potencialId = randomUUID();
    const daConsultora = await criar('/api/tarefas', {
      titulo: 'Ligar para a consultora',
      vinculo: { tipo: 'consultora', id: consultoraId },
    });
    const doPotencial = await criar('/api/tarefas', {
      titulo: 'Retornar ao potencial',
      vinculo: { tipo: 'potencial', id: potencialId },
    });
    await criar('/api/tarefas', { titulo: 'Tarefa da unidade' });
    await criar('/api/tarefas', { titulo: 'De outra consultora', vinculo: { tipo: 'consultora', id: randomUUID() } });
    const compromisso = await criar('/api/agenda', {
      tipo: 'reuniao',
      titulo: 'Reunião de acompanhamento',
      data: '2026-12-10',
      vinculo: { tipo: 'consultora', id: consultoraId },
    });
    // O mesmo ID como potencial não é a consultora.
    await criar('/api/agenda', {
      tipo: 'reuniao',
      titulo: 'Reunião de acompanhamento',
      data: '2026-12-10',
      vinculo: { tipo: 'potencial', id: consultoraId },
    });

    const exportacao = await exportar(diretora, `consultoraId=${consultoraId}&potencialId=${potencialId}`);

    expect(exportacao.servico).toBe('execucao');
    expect(exportacao.secoes.map((item) => item.assunto)).toEqual([...ASSUNTOS_POR_SERVICO.execucao]);
    expect(
      registrosDe(exportacao, 'tarefas')
        .map((registro) => registro.id)
        .sort(),
    ).toEqual([daConsultora, doPotencial].sort());
    const compromissos = registrosDe(exportacao, 'compromissos');
    expect(compromissos.map((registro) => registro.id)).toEqual([compromisso]);
    expect(compromissos[0]?.historico.map((alteracao) => alteracao.operacao)).toEqual(['INSERT']);
    expect(registrosDe(exportacao, 'ficha_da_cliente')).toEqual([]);
  });

  it('traz o passo a passo aplicado à consultora, as etapas dele e as tarefas de que ela é a responsável', async () => {
    const consultoraId = randomUUID();
    const roteiroId = await criar('/api/roteiros', { nome: `Roteiro ${randomUUID().slice(0, 8)}` });
    await diretora.post(`/api/roteiros/${roteiroId}/etapas`, {
      titulo: 'Boas-vindas',
      quemFaz: 'diretora',
      prazoEmDias: 0,
    });
    await diretora.post(`/api/roteiros/${roteiroId}/etapas`, {
      titulo: 'Lista de nomes',
      quemFaz: 'consultora',
      prazoEmDias: 2,
    });
    const aplicacao = await diretora.post(`/api/roteiros/${roteiroId}/aplicacoes`, {
      vinculo: { tipo: 'consultora', id: consultoraId },
    });
    expect(aplicacao.status, JSON.stringify(aplicacao.corpo)).toBe(201);
    const { id: aplicacaoId, etapas } = aplicacao.json<{ id: string; etapas: { id: string }[] }>();
    // Responsável por uma tarefa ligada a outra pessoa: entra também.
    const comoResponsavel = await criar('/api/tarefas', {
      titulo: 'Ajudar no evento do potencial',
      responsavelConsultoraId: consultoraId,
      vinculo: { tipo: 'potencial', id: randomUUID() },
    });
    await criar('/api/tarefas', { titulo: 'De outra responsável', responsavelConsultoraId: randomUUID() });

    const registros = registrosDe(await exportar(diretora, `consultoraId=${consultoraId}`), 'tarefas');

    expect(registros.map((registro) => registro.id).sort()).toEqual(
      [aplicacaoId, ...etapas.map((etapa) => etapa.id), comoResponsavel].sort(),
    );
    const daAplicacao = registros.find((registro) => registro.id === aplicacaoId);
    expect(daAplicacao?.dados).toMatchObject({ roteiroId, vinculoTipo: 'consultora', vinculoId: consultoraId });
    expect(daAplicacao?.historico.map((alteracao) => alteracao.operacao)).toEqual(['INSERT']);
  });

  it('traz a ficha da cliente com o histórico e todos os consentimentos, concessões e revogações', async () => {
    const criada = await diretora.post('/api/clientes', { nome: 'Cliente Exportada', maioridadeConfirmada: true });
    expect(criada.status, JSON.stringify(criada.corpo)).toBe(201);
    const ficha = criada.json<FichaDaCliente>();
    const consentir = (consente: boolean) =>
      diretora.post(`/api/clientes/${ficha.id}/consentimentos`, { consente, data: hojeNoFuso(), canal: 'whatsapp' });
    expect((await consentir(true)).status).toBe(201);
    expect((await consentir(false)).status).toBe(201);

    const exportacao = await exportar(diretora, `clienteId=${ficha.id}`);

    const [registro] = registrosDe(exportacao, 'ficha_da_cliente');
    expect(registro?.id).toBe(ficha.id);
    expect(registro?.dados).toMatchObject({ nome: 'Cliente Exportada' });
    expect(registro?.dados).not.toHaveProperty('unidadeId');
    expect(registro?.historico[0]?.operacao).toBe('INSERT');
    const consentimentos = registrosDe(exportacao, 'consentimentos_de_ofertas');
    expect(consentimentos.map((item) => item.dados['consente'])).toEqual([true, false]);
    expect(consentimentos[0]?.dados['texto']).toEqual(expect.stringContaining('Consultora Exemplo'));
    // Quem registrou (ID e nome) é outra pessoa: fica fora da exportação.
    expect(consentimentos[0]?.dados).not.toHaveProperty('registradoPor');
    expect(consentimentos[0]?.dados).not.toHaveProperty('registradoPorNome');
    expect(JSON.stringify(exportacao)).not.toContain('Diretora Teste');
    expect(registrosDe(exportacao, 'tarefas')).toEqual([]);
    expect(registrosDe(exportacao, 'vendas')).toEqual([]);
  });

  it('traz as compras da cliente com os itens, os recebimentos e o estorno, sem o custo e sem quem registrou', async () => {
    const ficha = await novaCliente('Cliente Compradora');
    const outra = await novaCliente('Outra Compradora');
    const compra = await comprar(ficha.id);
    const devolvida = await comprar(ficha.id);
    const deOutra = await comprar(outra.id);
    const hoje = hojeNoFuso();
    expect(
      (await diretora.post(`/api/vendas/${compra}/recebimentos`, { data: hoje, valorEmCentavos: 5000 })).status,
    ).toBe(201);
    expect(
      (await diretora.post(`/api/vendas/${devolvida}/recebimentos`, { data: hoje, valorEmCentavos: 9980 })).status,
    ).toBe(201);
    const cancelada = await diretora.post(`/api/vendas/${devolvida}/cancelar`, {
      motivo: 'devolucao',
      dataDoEstorno: hoje,
    });
    expect(cancelada.status, JSON.stringify(cancelada.corpo)).toBe(200);

    const exportacao = await exportar(diretora, `clienteId=${ficha.id}`);

    const registros = registrosDe(exportacao, 'vendas');
    const vendas = registros.filter((registro) => 'clienteId' in registro.dados);
    const itens = registros.filter((registro) => 'nomeDoProduto' in registro.dados);
    const movimentos = registros.filter((registro) => 'valorEmCentavos' in registro.dados);
    expect(registros).toHaveLength(vendas.length + itens.length + movimentos.length);
    expect(vendas.map((registro) => registro.id).sort()).toEqual([compra, devolvida].sort());
    expect(registros.map((registro) => registro.id)).not.toContain(deOutra);
    expect(JSON.stringify(registros)).not.toContain(deOutra);

    const devolucao = vendas.find((registro) => registro.id === devolvida);
    expect(devolucao?.dados).toMatchObject({ clienteId: ficha.id, motivoDoCancelamento: 'devolucao' });
    expect(devolucao?.historico[0]?.operacao).toBe('INSERT');
    const doCancelamento = devolucao?.historico.find(
      (alteracao) =>
        alteracao.operacao === 'UPDATE' &&
        JSON.stringify(alteracao.dadosNovos).includes('"motivoDoCancelamento":"devolucao"'),
    );
    expect(doCancelamento?.autorPapel).toBe('diretora');
    expect(doCancelamento?.dadosNovos).not.toHaveProperty('canceladaPorNome');

    expect(itens).toHaveLength(2);
    for (const item of itens) {
      expect(item.dados).toMatchObject({ quantidade: 2, precoUnitarioEmCentavos: 4990 });
      // O custo é segredo comercial da consultora (LGPD, art. 19, II): não vai para a titular.
      expect(item.dados).not.toHaveProperty('custoUnitarioEmCentavos');
    }
    expect(movimentos.map((registro) => [registro.dados['tipo'], registro.dados['valorEmCentavos']])).toEqual([
      ['recebimento', 5000],
      ['recebimento', 9980],
      ['estorno', 9980],
    ]);
    expect(movimentos[0]?.historico.map((alteracao) => alteracao.operacao)).toEqual(['INSERT']);

    // Quem registrou, cancelou ou recebeu (ID e nome) é outra pessoa: fica fora, também no histórico.
    for (const campo of ['criadoPor', 'criadoPorNome', 'canceladaPor', 'canceladaPorNome', 'atualizadoPor']) {
      expect(devolucao?.dados).not.toHaveProperty(campo);
    }
    expect(movimentos[0]?.dados).not.toHaveProperty('registradoPorNome');
    expect(JSON.stringify(exportacao)).not.toContain('Diretora Teste');
    expect(JSON.stringify(exportacao)).not.toContain(diretora.contexto.usuarioId);
  });
});

describe('recusas', () => {
  it('ID de outra unidade não acha nada', async () => {
    const ficha = await novaCliente('Cliente Isolada');
    await comprar(ficha.id);
    const outraUnidade = new Cliente(app, novoContexto('diretora'));

    const exportacao = await exportar(outraUnidade, `clienteId=${ficha.id}`);

    expect(exportacao.secoes.every((item) => item.registros.length === 0)).toBe(true);
  });

  it('só a diretora exporta: administrador(a) e consultora recebem 403', async () => {
    for (const papel of ['administrador', 'consultora']) {
      const cliente = new Cliente(app, novoContexto(papel, diretora.contexto.unidadeId));
      const resposta = await cliente.get(`/api/titulares/execucao/dados?clienteId=${randomUUID()}`);
      expect(resposta.status, papel).toBe(403);
    }
  });

  it('sem token: 401', async () => {
    const resposta = await app.inject({
      method: 'GET',
      url: `/api/titulares/execucao/dados?clienteId=${randomUUID()}`,
    });
    expect(resposta.statusCode).toBe(401);
  });

  it('valida a consulta: ao menos um ID, IDs válidos e nenhum parâmetro desconhecido', async () => {
    for (const consulta of ['', 'clienteId=abc', `clienteId=${randomUUID()}&telefone=11999990000`]) {
      const resposta = await diretora.get(`/api/titulares/execucao/dados?${consulta}`);
      expect(resposta.status, consulta).toBe(400);
    }
  });
});
