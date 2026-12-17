/**
 * Base dos pedidos de titulares na identidade (ADR 0032): rota protegida pelo token de contexto, só a diretora, só a
 * unidade do contexto; e as garantias do banco com o papel da aplicação (RLS com FORCE, sem DELETE, registro de
 * acesso só para inserir).
 */
import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { pedidoDeTitularSchema } from '@central/contratos';
import amqp from 'amqplib';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Cliente, convidarMembro, criarUnidade, subirIdentidade, type Unidade } from './utilitarios.js';

const ROTA = '/api/titulares/identidade/pedidos';
const LETRAS_DO_PROTOCOLO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let app: NestFastifyApplication;
let banco: pg.Pool;

beforeAll(async () => {
  app = await subirIdentidade();
  banco = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
});

afterAll(async () => {
  await banco?.end();
  await app?.close();
});

async function tokenDe(cliente: Cliente): Promise<string> {
  const resposta = await cliente.post('/interno/contexto');
  if (resposta.status !== 200) throw new Error(`Token falhou: ${resposta.status}`);
  return resposta.json<{ token: string }>().token;
}

const comToken = (token: string) => ({ authorization: `Bearer ${token}` });

/** Executa numa transação com a unidade definida, como o serviço faz (Banco.naUnidade), com o papel da aplicação. */
async function naUnidade<T>(unidade: string | null, trabalho: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const cliente = await banco.connect();
  try {
    await cliente.query('begin');
    if (unidade) await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidade]);
    const resultado = await trabalho(cliente);
    await cliente.query('commit');
    return resultado;
  } catch (erro) {
    await cliente.query('rollback');
    throw erro;
  } finally {
    cliente.release();
  }
}

function protocolo(): string {
  const sufixo = Array.from({ length: 6 }, () => LETRAS_DO_PROTOCOLO[randomInt(LETRAS_DO_PROTOCOLO.length)]).join('');
  return `20261217-${sufixo}`;
}

async function novoPedido(unidade: Unidade, tipo: 'acesso' | 'eliminacao' = 'eliminacao'): Promise<string> {
  return naUnidade(unidade.unidadeId, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `insert into pedido_de_titular (unidade_id, protocolo, tipo, consultora_id, situacao, prazo_em, registrado_por)
       values ($1, $2, $3, $4, 'em_andamento', current_date + 15, $5) returning id`,
      [unidade.unidadeId, protocolo(), tipo, randomUUID(), unidade.diretoraId],
    );
    return rows[0]!.id;
  });
}

describe('GET /api/titulares/identidade/pedidos', () => {
  it('sem token de contexto: 401; token inválido: 401', async () => {
    const unidade = await criarUnidade(app);
    // A sessão da diretora não basta: a rota protegida exige o token que o gateway troca pela sessão.
    expect((await unidade.diretora.get(ROTA)).status).toBe(401);
    expect((await unidade.diretora.get(ROTA, comToken('nao.e.um-token'))).status).toBe(401);
  });

  it('sem a chave do gateway: 403, mesmo com um token válido', async () => {
    const unidade = await criarUnidade(app);
    const token = await tokenDe(unidade.diretora);
    expect((await new Cliente(app, false).get(ROTA, comToken(token))).status).toBe(403);
  });

  it('administrador e consultora: 403 (só a diretora cuida dos pedidos)', async () => {
    const unidade = await criarUnidade(app);
    for (const papel of ['administrador', 'consultora'] as const) {
      const { cliente } = await convidarMembro(app, unidade, papel);
      expect((await cliente.get(ROTA, comToken(await tokenDe(cliente)))).status, papel).toBe(403);
    }
  });

  it('diretora: lista vazia, sem cache', async () => {
    const unidade = await criarUnidade(app);
    const resposta = await unidade.diretora.get(ROTA, comToken(await tokenDe(unidade.diretora)));
    expect(resposta.status).toBe(200);
    expect(resposta.cabecalhos['cache-control']).toBe('no-store');
    expect(resposta.json()).toEqual([]);
  });

  it('cada diretora vê só os pedidos da unidade dela, no formato do contrato e do mais recente para o mais antigo', async () => {
    const [a, b] = await Promise.all([criarUnidade(app), criarUnidade(app)]);
    const acessoDeA = await novoPedido(a, 'acesso');
    const eliminacaoDeA = await novoPedido(a, 'eliminacao');
    const deB = await novoPedido(b);

    const resposta = await a.diretora.get(ROTA, comToken(await tokenDe(a.diretora)));
    expect(resposta.status).toBe(200);
    const pedidos = pedidoDeTitularSchema.array().parse(resposta.json());
    expect(pedidos.map((p) => p.id)).toEqual([eliminacaoDeA, acessoDeA]);
    expect(pedidos.map((p) => p.id)).not.toContain(deB);
    expect(pedidos[0]).toMatchObject({ tipo: 'eliminacao', situacao: 'em_andamento', registradoPor: a.diretoraId });
    expect(pedidos[0]!.andamento.map((s) => s.servico)).toEqual([
      'identidade',
      'equipe',
      'execucao',
      'desenvolvimento',
    ]);
    expect(pedidos[0]!.andamento.every((s) => s.concluidoEm === null && s.apagados === 0)).toBe(true);
    expect(pedidos[1]!.andamento).toEqual([]);

    const deOutraUnidade = await b.diretora.get(ROTA, comToken(await tokenDe(b.diretora)));
    expect(deOutraUnidade.json<{ id: string }[]>().map((p) => p.id)).toEqual([deB]);
  });
});

describe('garantias do banco (papel da aplicação)', () => {
  it('sem a unidade na transação, não vê nem grava pedido (RLS com FORCE)', async () => {
    const unidade = await criarUnidade(app);
    await novoPedido(unidade);
    const { rows } = await naUnidade(null, (c) => c.query('select id from pedido_de_titular'));
    expect(rows).toEqual([]);
    await expect(
      naUnidade(randomUUID(), (c) =>
        c.query(
          `insert into pedido_de_titular (unidade_id, protocolo, tipo, consultora_id, situacao, prazo_em, registrado_por)
           values ($1, $2, 'acesso', $3, 'em_andamento', current_date, $3)`,
          [unidade.unidadeId, protocolo(), randomUUID()],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('o pedido não se apaga nem muda de pessoa ou de tipo; só a resposta é atualizada', async () => {
    const unidade = await criarUnidade(app);
    const id = await novoPedido(unidade);
    const naMinhaUnidade = (sql: string) => naUnidade(unidade.unidadeId, (c) => c.query(sql, [id]));
    await expect(naMinhaUnidade('delete from pedido_de_titular where id = $1')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(naMinhaUnidade(`update pedido_de_titular set tipo = 'acesso' where id = $1`)).rejects.toMatchObject({
      code: '42501',
    });
    await expect(
      naMinhaUnidade(`update pedido_de_titular set consultora_id = null where id = $1`),
    ).rejects.toMatchObject({ code: '42501' });
    const { rowCount } = await naUnidade(unidade.unidadeId, (c) =>
      c.query(
        `update pedido_de_titular set situacao = 'respondido', respondido_em = current_date, respondido_por = $2
         where id = $1`,
        [id, unidade.diretoraId],
      ),
    );
    expect(rowCount).toBe(1);
  });

  it('o registro de acesso copiado só se insere: não se lê, muda nem apaga pela aplicação', async () => {
    const unidade = await criarUnidade(app);
    const pedido = await novoPedido(unidade);
    await naUnidade(unidade.unidadeId, (c) =>
      c.query(
        `insert into registro_de_acesso (unidade_id, pedido_id, conta_id, endereco_ip, inicio, ultima_atividade, fim)
         values ($1, $2, $3, '10.0.0.1', now(), now(), now())`,
        [unidade.unidadeId, pedido, unidade.diretoraId],
      ),
    );
    for (const sql of [
      'select * from registro_de_acesso',
      'delete from registro_de_acesso',
      'update registro_de_acesso set fim = now()',
    ]) {
      await expect(
        naUnidade(unidade.unidadeId, (c) => c.query(sql)),
        sql,
      ).rejects.toMatchObject({ code: '42501' });
    }
  });
});

describe('usuário identidade no RabbitMQ', () => {
  it('publica em central.eventos, mas não cria fila nem lê a fila de outro serviço', async () => {
    const conexao = await amqp.connect(inject('mensageriaUrl'));
    conexao.on('error', () => {});
    try {
      const publicar = await conexao.createConfirmChannel();
      publicar.publish('central.eventos', 'teste.permissao', Buffer.from('{}'));
      await publicar.waitForConfirms();

      const criar = await conexao.createChannel();
      criar.on('error', () => {});
      await expect(criar.assertQueue('fila-intrusa')).rejects.toThrow(/ACCESS_REFUSED/);

      const ler = await conexao.createChannel();
      ler.on('error', () => {});
      await expect(ler.consume('equipe.eventos', () => {})).rejects.toThrow(/ACCESS_REFUSED/);
    } finally {
      await conexao.close().catch(() => {});
    }
  });
});
