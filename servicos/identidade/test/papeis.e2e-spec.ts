/**
 * Quem pode editar (item "definir quem pode editar" do PDF; regra confirmada em 02/12/2026):
 * - diretora e administradora alteram os dados da unidade (ex.: o nome) e mudam o papel das pessoas;
 * - dar ou tirar o papel de diretora é só da diretora, e a unidade nunca fica sem diretora;
 * - a consultora não altera a unidade nem papéis.
 * A troca de papel vale na hora: o papel é relido a cada troca de token (ver contexto.e2e-spec.ts).
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { verificadorPorJwksLocal } from '@central/nucleo/acesso';
import { and, eq } from 'drizzle-orm';
import type { JSONWebKeySet } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { member, organization, user } from '../src/acesso/acesso.schema.js';
import { bancoDaApp, Cliente, convidarMembro, criarUnidade, subirIdentidade, type Unidade } from './utilitarios.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await subirIdentidade();
});

afterAll(async () => {
  await app?.close();
});

async function vinculo(unidadeId: string, email: string): Promise<{ id: string; role: string }> {
  const [linha] = await bancoDaApp(app)
    .select({ id: member.id, role: member.role })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, unidadeId), eq(user.email, email)));
  if (!linha) throw new Error(`Vínculo de ${email} não encontrado`);
  return linha;
}

const mudarPapel = (quem: Cliente, unidade: Unidade, memberId: string, role: string) =>
  quem.post('/api/auth/organization/update-member-role', { memberId, role, organizationId: unidade.unidadeId });

const renomearUnidade = (quem: Cliente, unidade: Unidade, nome: string) =>
  quem.post('/api/auth/organization/update', { data: { name: nome }, organizationId: unidade.unidadeId });

async function papelNoToken(cliente: Cliente): Promise<string> {
  const jwks = (await new Cliente(app, false).get('/interno/jwks')).json<JSONWebKeySet>();
  const { token } = (await cliente.post('/interno/contexto')).json<{ token: string }>();
  return (await verificadorPorJwksLocal(jwks)(token)).papel;
}

describe('dados da unidade', () => {
  it('diretora e administradora alteram o nome da unidade; consultora não', async () => {
    const unidade = await criarUnidade(app);
    const administradora = await convidarMembro(app, unidade, 'administrador');
    const consultora = await convidarMembro(app, unidade, 'consultora');

    expect((await renomearUnidade(unidade.diretora, unidade, 'Unidade pela diretora')).status).toBe(200);
    expect((await renomearUnidade(administradora.cliente, unidade, 'Unidade pela administradora')).status).toBe(200);
    expect((await renomearUnidade(consultora.cliente, unidade, 'Unidade pela consultora')).status).toBe(403);

    const [atual] = await bancoDaApp(app)
      .select({ nome: organization.name })
      .from(organization)
      .where(eq(organization.id, unidade.unidadeId));
    expect(atual?.nome).toBe('Unidade pela administradora');
  });
});

describe('papel das pessoas', () => {
  it('administradora torna uma consultora administradora e desfaz; vale no token seguinte', async () => {
    const unidade = await criarUnidade(app);
    const administradora = await convidarMembro(app, unidade, 'administrador');
    const consultora = await convidarMembro(app, unidade, 'consultora');
    const membro = await vinculo(unidade.unidadeId, consultora.email);
    const listarEquipe = () =>
      consultora.cliente.get(`/api/auth/organization/list-members?organizationId=${unidade.unidadeId}`);

    // Como consultora, não vê a equipe (LGPD).
    expect((await listarEquipe()).status).toBe(403);

    expect((await mudarPapel(administradora.cliente, unidade, membro.id, 'administrador')).status).toBe(200);
    expect((await vinculo(unidade.unidadeId, consultora.email)).role).toBe('administrador');
    expect(await papelNoToken(consultora.cliente)).toBe('administrador');
    expect((await listarEquipe()).status).toBe(200);

    expect((await mudarPapel(administradora.cliente, unidade, membro.id, 'consultora')).status).toBe(200);
    expect(await papelNoToken(consultora.cliente)).toBe('consultora');
    expect((await listarEquipe()).status).toBe(403);
  });

  it('administradora não dá nem tira o papel de diretora, nem remove a diretora', async () => {
    const unidade = await criarUnidade(app);
    const administradora = await convidarMembro(app, unidade, 'administrador');
    const consultora = await convidarMembro(app, unidade, 'consultora');

    const promover = await mudarPapel(
      administradora.cliente,
      unidade,
      (await vinculo(unidade.unidadeId, consultora.email)).id,
      'diretora',
    );
    expect(promover.status).toBe(403);
    const rebaixarDiretora = await mudarPapel(
      administradora.cliente,
      unidade,
      (await vinculo(unidade.unidadeId, unidade.diretoraEmail)).id,
      'consultora',
    );
    expect(rebaixarDiretora.status).toBe(403);
    const removerDiretora = await administradora.cliente.post('/api/auth/organization/remove-member', {
      memberIdOrEmail: unidade.diretoraEmail,
      organizationId: unidade.unidadeId,
    });
    expect(removerDiretora.status).toBe(400);
    expect((await vinculo(unidade.unidadeId, unidade.diretoraEmail)).role).toBe('diretora');
  });

  it('consultora não muda o papel de ninguém, nem o próprio', async () => {
    const unidade = await criarUnidade(app);
    const administradora = await convidarMembro(app, unidade, 'administrador');
    const consultora = await convidarMembro(app, unidade, 'consultora');

    const outra = await mudarPapel(
      consultora.cliente,
      unidade,
      (await vinculo(unidade.unidadeId, administradora.email)).id,
      'consultora',
    );
    expect(outra.status).toBe(403);
    const propria = await mudarPapel(
      consultora.cliente,
      unidade,
      (await vinculo(unidade.unidadeId, consultora.email)).id,
      'administrador',
    );
    expect(propria.status).toBe(403);
  });

  it('só a diretora nomeia outra diretora, e a unidade nunca fica sem diretora', async () => {
    const unidade = await criarUnidade(app);
    const administradora = await convidarMembro(app, unidade, 'administrador');
    const diretora = await vinculo(unidade.unidadeId, unidade.diretoraEmail);

    // Única diretora não pode deixar de ser diretora.
    expect((await mudarPapel(unidade.diretora, unidade, diretora.id, 'administrador')).status).toBe(400);

    const membro = await vinculo(unidade.unidadeId, administradora.email);
    expect((await mudarPapel(unidade.diretora, unidade, membro.id, 'diretora')).status).toBe(200);
    expect(await papelNoToken(administradora.cliente)).toBe('diretora');

    // Com duas diretoras, uma pode voltar a ser administradora.
    expect((await mudarPapel(unidade.diretora, unidade, membro.id, 'administrador')).status).toBe(200);
    expect((await vinculo(unidade.unidadeId, administradora.email)).role).toBe('administrador');
  });

  it('papel que não existe é recusado', async () => {
    const unidade = await criarUnidade(app);
    const consultora = await convidarMembro(app, unidade, 'consultora');
    const resposta = await mudarPapel(
      unidade.diretora,
      unidade,
      (await vinculo(unidade.unidadeId, consultora.email)).id,
      'superusuaria',
    );
    expect(resposta.status).toBe(400);
    expect((await vinculo(unidade.unidadeId, consultora.email)).role).toBe('consultora');
  });
});
