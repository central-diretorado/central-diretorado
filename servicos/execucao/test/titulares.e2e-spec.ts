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
  });
});

describe('recusas', () => {
  it('ID de outra unidade não acha nada', async () => {
    const criada = await diretora.post('/api/clientes', { nome: 'Cliente Isolada', maioridadeConfirmada: true });
    const ficha = criada.json<FichaDaCliente>();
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
