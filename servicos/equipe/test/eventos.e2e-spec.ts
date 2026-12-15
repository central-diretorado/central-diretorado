/**
 * Eventos de consultora: saem pela caixa de saída e chegam ao RabbitMQ, com o contrato combinado,
 * sem dados pessoais desnecessários, com o user-id do serviço (o consumidor confere quem publicou), e o usuário do
 * serviço não consegue mexer na topologia.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { type Consultora, dadosDeConsultoraNoEventoSchema, envelopeDeEventoSchema } from '@central/contratos';
import amqp from 'amqplib';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Cliente, novoContexto, ouvirEventos, subirEquipe } from './utilitarios.js';

let app: NestFastifyApplication;
let ouvinte: Awaited<ReturnType<typeof ouvirEventos>>;

beforeAll(async () => {
  app = await subirEquipe();
  ouvinte = await ouvirEventos('consultora.*');
});

afterAll(async () => {
  await ouvinte?.fechar();
  await app?.close();
});

describe('eventos de consultora', () => {
  it('criar, editar e arquivar publicam eventos com o contrato e a unidade certos', async () => {
    const diretora = new Cliente(app, novoContexto('diretora'));
    const criada = (
      await diretora.post('/api/consultoras', {
        nome: 'Beltrana',
        codigoMk: 'EV001',
        telefone: '11988887777',
        email: 'beltrana@exemplo.test',
        observacoes: 'anotação interna',
      })
    ).json<Consultora>();

    const doCriado = await ouvinte.esperar(
      (e) => e.tipo === 'consultora.criada' && (e.dados as { consultoraId: string }).consultoraId === criada.id,
    );
    expect(envelopeDeEventoSchema.parse(doCriado.envelope)).toMatchObject({
      tipo: 'consultora.criada',
      versao: 1,
      origem: 'equipe',
      unidadeId: diretora.contexto.unidadeId,
    });
    expect(dadosDeConsultoraNoEventoSchema.parse(doCriado.envelope.dados)).toMatchObject({
      nome: 'Beltrana',
      codigoMk: 'EV001',
      arquivada: false,
    });
    // Minimização de dados: contato e observações NÃO trafegam no barramento.
    expect(JSON.stringify(doCriado.envelope)).not.toMatch(/988887777|beltrana@exemplo|anotação/);
    // Propriedades AMQP: persistente, com id (para o consumidor descartar repetição), tipo e user-id.
    expect(doCriado.propriedades.deliveryMode).toBe(2);
    expect(doCriado.propriedades.messageId).toBe(doCriado.envelope.id);
    // user-id: o RabbitMQ confere com o login, e o consumidor confere com o dono do evento.
    expect(doCriado.propriedades.userId).toBe('equipe');
    expect(doCriado.rota).toBe('consultora.criada');

    await diretora.patch(`/api/consultoras/${criada.id}`, { statusOficial: 'A3' });
    const doAtualizado = await ouvinte.esperar(
      (e) => e.tipo === 'consultora.atualizada' && (e.dados as { consultoraId: string }).consultoraId === criada.id,
    );
    expect((doAtualizado.envelope.dados as { statusOficial: string }).statusOficial).toBe('A3');

    await diretora.post(`/api/consultoras/${criada.id}/arquivar`);
    const doArquivado = await ouvinte.esperar(
      (e) => e.tipo === 'consultora.arquivada' && (e.dados as { consultoraId: string }).consultoraId === criada.id,
    );
    expect((doArquivado.envelope.dados as { arquivada: boolean }).arquivada).toBe(true);
    expect(new Set([doCriado.envelope.id, doAtualizado.envelope.id, doArquivado.envelope.id]).size).toBe(3);
  });

  it('alteração recusada não publica evento (evento e dado nascem na mesma transação)', async () => {
    const diretora = new Cliente(app, novoContexto('diretora'));
    await diretora.post('/api/consultoras', { nome: 'Original', codigoMk: 'DUP01' });
    const repetida = await diretora.post('/api/consultoras', { nome: 'Repetida', codigoMk: 'DUP01' });
    expect(repetida.status).toBe(409);
    await new Promise((r) => setTimeout(r, 2_500));
    expect(ouvinte.recebidos.some((r) => (r.envelope.dados as { nome: string }).nome === 'Repetida')).toBe(false);
  });
});

describe('permissões do serviço no RabbitMQ (menor privilégio)', () => {
  it('o usuário do serviço de equipe não consegue criar filas (a fila que ele lê vem da infraestrutura)', async () => {
    const conexao = await amqp.connect(inject('mensageriaUrl'));
    conexao.on('error', () => {});
    try {
      const canal = await conexao.createChannel();
      canal.on('error', () => {});
      await expect(canal.assertQueue('fila-intrusa')).rejects.toThrow(/ACCESS_REFUSED/);
    } finally {
      await conexao.close().catch(() => {});
    }
  });
});
