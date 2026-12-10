/**
 * Exportação dos dados de uma titular (ADR 0032): seções da equipe com o histórico de alterações, só para a
 * diretora, sem dados de outra unidade, sem campos internos e sem cache.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  ASSUNTOS_POR_SERVICO,
  type ConversaoDePotencial,
  type Consultora,
  type ExportacaoDoServico,
  exportacaoDoServicoSchema,
  type Potencial,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirEquipe } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;

beforeAll(async () => {
  app = await subirEquipe();
  diretora = new Cliente(app, novoContexto('diretora'));
});

afterAll(async () => {
  await app?.close();
});

async function criarConsultora(cliente: Cliente, dados: Record<string, unknown>): Promise<Consultora> {
  const resposta = await cliente.post('/api/consultoras', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Consultora>();
}

async function criarPotencial(cliente: Cliente, dados: Record<string, unknown>): Promise<Potencial> {
  const resposta = await cliente.post('/api/potenciais', { maioridadeConfirmada: true, ...dados });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Potencial>();
}

async function exportar(cliente: Cliente, consulta: string): Promise<ExportacaoDoServico> {
  const resposta = await cliente.get(`/api/titulares/equipe/dados?${consulta}`);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  expect(resposta.cabecalhos['cache-control']).toBe('no-store');
  return exportacaoDoServicoSchema.parse(resposta.corpo);
}

function secao(exportacao: ExportacaoDoServico, assunto: string) {
  const encontrada = exportacao.secoes.find((item) => item.assunto === assunto);
  expect(encontrada, assunto).toBeDefined();
  return encontrada!;
}

describe('exportação da equipe', () => {
  it('traz a consultora com o histórico completo, o potencial de origem e os contatos, sem campos internos', async () => {
    const potencial = await criarPotencial(diretora, {
      nome: 'Titular Exportada',
      telefone: '11955554444',
      email: 'titular@exemplo.test',
    });
    const contato = await diretora.post(`/api/potenciais/${potencial.id}/interacoes`, { canal: 'telefone' });
    expect(contato.status, JSON.stringify(contato.corpo)).toBe(201);
    const conversao = await diretora.post(`/api/potenciais/${potencial.id}/conversao`, {
      modo: 'criar',
      codigoMk: 'tx001',
    });
    expect(conversao.status, JSON.stringify(conversao.corpo)).toBe(200);
    const { consultora } = conversao.json<ConversaoDePotencial>();
    await diretora.patch(`/api/consultoras/${consultora.id}`, { observacoes: 'Prefere contato à tarde' });

    const exportacao = await exportar(diretora, `consultoraId=${consultora.id}`);

    expect(exportacao.servico).toBe('equipe');
    expect(exportacao.secoes.map((item) => item.assunto)).toEqual([...ASSUNTOS_POR_SERVICO.equipe]);

    const [cadastro] = secao(exportacao, 'cadastro_de_consultora').registros;
    expect(cadastro?.id).toBe(consultora.id);
    expect(cadastro?.dados).toMatchObject({
      nome: 'Titular Exportada',
      codigoMk: 'TX001',
      telefone: '11955554444',
      observacoes: 'Prefere contato à tarde',
    });
    expect(cadastro?.dados).not.toHaveProperty('unidadeId');
    expect(cadastro?.dados).not.toHaveProperty('criadoPor');
    // O histórico vem em ordem cronológica, com o conteúdo copiado e o PAPEL de quem alterou, nunca o nome.
    expect(cadastro?.historico.map((alteracao) => alteracao.operacao)).toEqual(['INSERT', 'UPDATE']);
    expect(cadastro?.historico[1]).toMatchObject({
      autorPapel: 'diretora',
      dadosAnteriores: { observacoes: null },
      dadosNovos: { observacoes: 'Prefere contato à tarde' },
    });
    expect(cadastro?.historico[1]?.dadosNovos).not.toHaveProperty('unidadeId');
    expect(JSON.stringify(exportacao)).not.toContain('Diretora Teste');

    // O potencial que virou esta consultora é o começo da história dela.
    const potenciais = secao(exportacao, 'cadastro_de_potencial').registros;
    expect(potenciais.map((registro) => registro.id)).toEqual([potencial.id]);
    expect(secao(exportacao, 'contatos_de_potencial').registros).toHaveLength(1);
    expect(secao(exportacao, 'reativacao').registros).toEqual([]);
  });

  it('pelo ID do potencial, traz só o potencial e os contatos dele', async () => {
    const potencial = await criarPotencial(diretora, { nome: 'Potencial Exportado' });
    await diretora.post(`/api/potenciais/${potencial.id}/interacoes`, { canal: 'whatsapp' });
    await diretora.post(`/api/potenciais/${potencial.id}/interacoes`, { canal: 'telefone' });

    const exportacao = await exportar(diretora, `potencialId=${potencial.id}`);

    expect(secao(exportacao, 'cadastro_de_consultora').registros).toEqual([]);
    expect(secao(exportacao, 'cadastro_de_potencial').registros.map((registro) => registro.id)).toEqual([potencial.id]);
    const contatos = secao(exportacao, 'contatos_de_potencial').registros;
    expect(contatos).toHaveLength(2);
    // Contato não tem gatilho de auditoria: a própria tabela já é o histórico.
    expect(contatos.every((registro) => registro.historico.length === 0)).toBe(true);
  });

  it('um ID sem registro devolve todas as seções, vazias', async () => {
    const semRegistro = await exportar(diretora, `contaId=${randomUUID()}`);
    expect(semRegistro.secoes.every((item) => item.registros.length === 0)).toBe(true);
  });
});

describe('recusas', () => {
  it('ID de outra unidade não acha nada', async () => {
    const consultora = await criarConsultora(diretora, { nome: 'Consultora Isolada' });
    const outraUnidade = new Cliente(app, novoContexto('diretora'));

    const exportacao = await exportar(outraUnidade, `consultoraId=${consultora.id}`);

    expect(exportacao.secoes.every((item) => item.registros.length === 0)).toBe(true);
  });

  it('só a diretora exporta: administrador(a) e consultora recebem 403', async () => {
    const consultora = await criarConsultora(diretora, { nome: 'Consultora Protegida' });
    for (const papel of ['administrador', 'consultora']) {
      const cliente = new Cliente(app, novoContexto(papel, diretora.contexto.unidadeId));
      const resposta = await cliente.get(`/api/titulares/equipe/dados?consultoraId=${consultora.id}`);
      expect(resposta.status, papel).toBe(403);
    }
  });

  it('sem token: 401', async () => {
    const resposta = await app.inject({
      method: 'GET',
      url: `/api/titulares/equipe/dados?consultoraId=${randomUUID()}`,
    });
    expect(resposta.statusCode).toBe(401);
  });

  it('valida a consulta: ao menos um ID, IDs válidos e nenhum parâmetro desconhecido', async () => {
    for (const consulta of ['', 'consultoraId=abc', `consultoraId=${randomUUID()}&nome=Fulana`]) {
      const resposta = await diretora.get(`/api/titulares/equipe/dados?${consulta}`);
      expect(resposta.status, consulta).toBe(400);
    }
  });
});
