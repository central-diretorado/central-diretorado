/**
 * Clientes (tela 05, a ficha): cadastro com a confirmação de 18 anos ou mais, opções fechadas, busca, edição,
 * arquivamento, configuração do nome, consentimento de ofertas (concessão, revogação, prova e recusas), alterações
 * simultâneas, isolamento entre unidades e papéis.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  hojeNoFuso,
  somarDias,
  textoDoConsentimentoDeOfertas,
  type Cliente as FichaDaCliente,
  type ConfiguracaoDeClientes,
  type ConsentimentoDeOfertas,
  type Pagina,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirExecucao } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;
let outraUnidade: Cliente;

const NOME_DA_CONSULTORA = 'Consultora Exemplo';

beforeAll(async () => {
  app = await subirExecucao();
  diretora = new Cliente(app, novoContexto('diretora'));
  outraUnidade = new Cliente(app, novoContexto('diretora'));
  const configurada = await diretora.put('/api/clientes/configuracao', { nomeDaConsultora: NOME_DA_CONSULTORA });
  if (configurada.status !== 200) throw new Error(`Configuração de clientes não gravada: ${configurada.status}`);
});

afterAll(async () => {
  await app?.close();
});

async function criarCliente(quem: Cliente, dados: Record<string, unknown> = {}): Promise<FichaDaCliente> {
  const resposta = await quem.post('/api/clientes', { nome: 'Cliente Exemplo', maioridadeConfirmada: true, ...dados });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<FichaDaCliente>();
}

async function listar(quem: Cliente, consulta = ''): Promise<Pagina<FichaDaCliente>> {
  const resposta = await quem.get(`/api/clientes?${consulta}`);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<Pagina<FichaDaCliente>>();
}

const consentir = (quem: Cliente, id: string, dados: Record<string, unknown> = {}) =>
  quem.post(`/api/clientes/${id}/consentimentos`, { consente: true, data: hojeNoFuso(), canal: 'whatsapp', ...dados });

describe('cadastro', () => {
  it('cria com a maioridade confirmada pelo servidor (quando e quem), opções ordenadas e sem consentimento', async () => {
    const antes = Date.now();
    const criada = await criarCliente(diretora, {
      nome: '  Ana Exemplo ',
      telefone: '(11) 98888-7777',
      email: 'Ana@Exemplo.com',
      tipoDePele: 'mista',
      necessidades: ['area_dos_olhos', 'hidratacao'],
      interesses: ['maquiagem'],
      canalPreferido: 'whatsapp',
    });
    expect(criada).toMatchObject({
      nome: 'Ana Exemplo',
      telefone: '11988887777',
      email: 'ana@exemplo.com',
      tipoDePele: 'mista',
      necessidades: ['hidratacao', 'area_dos_olhos'],
      interesses: ['maquiagem'],
      canalPreferido: 'whatsapp',
      maioridadeConfirmadaPor: diretora.contexto.usuarioId,
      consentimentoDeOfertas: null,
      arquivadaEm: null,
    });
    expect(Date.parse(criada.maioridadeConfirmadaEm)).toBeGreaterThanOrEqual(antes - 5_000);
    expect((await diretora.get(`/api/clientes/${criada.id}`)).json<FichaDaCliente>()).toEqual(criada);
  });

  it('sem opções, guarda listas vazias e nulos', async () => {
    const criada = await criarCliente(diretora, { nome: 'Bia Exemplo' });
    expect(criada).toMatchObject({
      telefone: null,
      email: null,
      tipoDePele: null,
      necessidades: [],
      interesses: [],
      canalPreferido: null,
    });
  });

  it('recusa sem a confirmação de idade, com opção fora das listas, texto livre ou autoria no corpo', async () => {
    const base = { nome: 'Recusada', maioridadeConfirmada: true };
    const recusas = [
      { nome: 'Sem confirmação' },
      { ...base, maioridadeConfirmada: false },
      { ...base, tipoDePele: 'sensivel' },
      { ...base, necessidades: ['acne'] },
      { ...base, interesses: ['remedios'] },
      { ...base, canalPreferido: 'carta' },
      { ...base, observacoes: 'Tem alergia' },
      { ...base, maioridadeConfirmadaPor: randomUUID() },
      { ...base, consentimentoDeOfertas: { consente: true } },
      { ...base, unidadeId: randomUUID() },
      { ...base, nome: 'x' },
    ];
    for (const corpo of recusas) {
      const resposta = await diretora.post('/api/clientes', corpo);
      expect(resposta.status, JSON.stringify(corpo)).toBe(400);
    }
  });
});

describe('lista, busca e edição', () => {
  it('busca por nome, e-mail e dígitos do telefone; pagina por nome', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarCliente(unidade, { nome: 'Carla Exemplo', email: 'carla@exemplo.com', telefone: '11977776666' });
    await criarCliente(unidade, { nome: 'Dora Exemplo', email: 'dora@exemplo.com', telefone: '21955554444' });
    await criarCliente(unidade, { nome: 'Eva 100% Exemplo' });
    const nomes = (pagina: Pagina<FichaDaCliente>) => pagina.itens.map((cliente) => cliente.nome);
    expect(nomes(await listar(unidade))).toEqual(['Carla Exemplo', 'Dora Exemplo', 'Eva 100% Exemplo']);
    expect(nomes(await listar(unidade, 'busca=dora'))).toEqual(['Dora Exemplo']);
    expect(nomes(await listar(unidade, 'busca=carla%40exemplo'))).toEqual(['Carla Exemplo']);
    expect(nomes(await listar(unidade, `busca=${encodeURIComponent('(21) 95555')}`))).toEqual(['Dora Exemplo']);
    // Curinga digitado é literal.
    expect(nomes(await listar(unidade, `busca=${encodeURIComponent('100%')}`))).toEqual(['Eva 100% Exemplo']);
    expect(nomes(await listar(unidade, `busca=${encodeURIComponent('%')}`))).toEqual(['Eva 100% Exemplo']);
    const pagina = await listar(unidade, 'tamanhoPagina=2&pagina=2');
    expect({ total: pagina.total, nomes: nomes(pagina) }).toEqual({ total: 3, nomes: ['Eva 100% Exemplo'] });
  });

  it('ordena a base inteira pelo nome nos dois sentidos e recusa coluna fora da lista', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarCliente(unidade, { nome: 'Carla Exemplo' });
    await criarCliente(unidade, { nome: 'Ana Exemplo' });
    await criarCliente(unidade, { nome: 'Bia Exemplo' });
    const nomes = (pagina: Pagina<FichaDaCliente>) => pagina.itens.map((cliente) => cliente.nome);
    expect(nomes(await listar(unidade, 'ordenarPor=nome&sentido=decrescente'))).toEqual([
      'Carla Exemplo',
      'Bia Exemplo',
      'Ana Exemplo',
    ]);
    // A ordem vale para a base inteira: a segunda página continua de onde a primeira parou.
    expect(nomes(await listar(unidade, 'ordenarPor=nome&sentido=decrescente&tamanhoPagina=2&pagina=2'))).toEqual([
      'Ana Exemplo',
    ]);
    expect((await unidade.get('/api/clientes?ordenarPor=criadoEm')).status).toBe(400);
    expect((await unidade.get('/api/clientes?ordenarPor=nome&sentido=desc')).status).toBe(400);
  });

  it('edita só o que veio, apaga opções com vazio e não aceita a confirmação de idade', async () => {
    const criada = await criarCliente(diretora, {
      tipoDePele: 'seca',
      necessidades: ['manchas'],
      telefone: '11988887777',
    });
    const editada = await diretora.patch(`/api/clientes/${criada.id}`, {
      tipoDePele: '',
      necessidades: [],
      interesses: ['fragrancias', 'corpo_e_banho'],
    });
    expect(editada.status, JSON.stringify(editada.corpo)).toBe(200);
    expect(editada.json<FichaDaCliente>()).toMatchObject({
      tipoDePele: null,
      necessidades: [],
      interesses: ['fragrancias', 'corpo_e_banho'],
      telefone: '11988887777',
    });
    expect((await diretora.patch(`/api/clientes/${criada.id}`, { maioridadeConfirmada: true })).status).toBe(400);
    expect((await diretora.patch(`/api/clientes/${criada.id}`, {})).status).toBe(400);
    expect((await diretora.patch(`/api/clientes/${randomUUID()}`, { nome: 'Ninguém' })).status).toBe(404);
  });

  it('arquivada sai da lista padrão, fica somente leitura e volta ao desarquivar', async () => {
    const criada = await criarCliente(diretora, { nome: 'Fernanda Arquivável' });
    const arquivada = await diretora.post(`/api/clientes/${criada.id}/arquivar`);
    expect(arquivada.status).toBe(200);
    expect(arquivada.json<FichaDaCliente>().arquivadaEm).not.toBeNull();
    // Idempotente.
    expect((await diretora.post(`/api/clientes/${criada.id}/arquivar`)).status).toBe(200);
    expect((await listar(diretora, 'busca=Arquivável')).total).toBe(0);
    expect((await listar(diretora, 'busca=Arquivável&situacao=arquivadas')).total).toBe(1);
    expect((await listar(diretora, `ids=${criada.id}&situacao=todas`)).total).toBe(1);
    const editar = await diretora.patch(`/api/clientes/${criada.id}`, { nome: 'Outro nome' });
    expect(editar.status).toBe(409);
    expect(editar.json()).toMatchObject({ codigo: 'CLIENTE_ARQUIVADA' });
    expect((await consentir(diretora, criada.id)).json()).toMatchObject({ codigo: 'CLIENTE_ARQUIVADA' });

    const desarquivada = await diretora.post(`/api/clientes/${criada.id}/desarquivar`);
    expect(desarquivada.json<FichaDaCliente>().arquivadaEm).toBeNull();
    expect((await diretora.patch(`/api/clientes/${criada.id}`, { nome: 'Fernanda Exemplo' })).status).toBe(200);
  });
});

describe('consentimento de ofertas', () => {
  it('concede com o texto montado pelo servidor e revoga; o histórico guarda quando e quem', async () => {
    const criada = await criarCliente(diretora, { canalPreferido: 'ligacao' });
    const dia = somarDias(hojeNoFuso(), -3);
    const concedida = await consentir(diretora, criada.id, { data: dia, canal: 'whatsapp' });
    expect(concedida.status, JSON.stringify(concedida.corpo)).toBe(201);
    expect(concedida.json<FichaDaCliente>().consentimentoDeOfertas).toMatchObject({
      consente: true,
      data: dia,
      canal: 'whatsapp',
      texto: textoDoConsentimentoDeOfertas(NOME_DA_CONSULTORA),
      registradoPor: diretora.contexto.usuarioId,
      registradoPorNome: diretora.contexto.nome,
    });
    // O canal preferido continua o mesmo: são campos separados.
    expect(concedida.json<FichaDaCliente>().canalPreferido).toBe('ligacao');

    const administradora = new Cliente(
      app,
      novoContexto('administrador', diretora.contexto.unidadeId, 'Administradora Teste'),
    );
    const revogada = await consentir(administradora, criada.id, { consente: false, canal: 'ligacao' });
    expect(revogada.status, JSON.stringify(revogada.corpo)).toBe(201);
    expect(revogada.json<FichaDaCliente>().consentimentoDeOfertas).toMatchObject({
      consente: false,
      texto: null,
      registradoPor: administradora.contexto.usuarioId,
      registradoPorNome: 'Administradora Teste',
    });

    const historico = (await diretora.get(`/api/clientes/${criada.id}/consentimentos`)).json<
      ConsentimentoDeOfertas[]
    >();
    expect(historico.map((registro) => [registro.consente, registro.registradoPorNome])).toEqual([
      [false, 'Administradora Teste'],
      [true, diretora.contexto.nome],
    ]);
    // A cliente pode aceitar de novo depois de revogar.
    expect((await consentir(diretora, criada.id)).status).toBe(201);
  });

  it('mudar o nome configurado não altera os textos já aceitos', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    expect((await unidade.put('/api/clientes/configuracao', { nomeDaConsultora: 'Nome Antigo' })).status).toBe(200);
    const criada = await criarCliente(unidade);
    await consentir(unidade, criada.id);
    const nova = await unidade.put('/api/clientes/configuracao', { nomeDaConsultora: ' Nome Novo ' });
    expect(nova.json<ConfiguracaoDeClientes>()).toMatchObject({
      nomeDaConsultora: 'Nome Novo',
      textoDoConsentimento: textoDoConsentimentoDeOfertas('Nome Novo'),
    });
    const lida = (await unidade.get(`/api/clientes/${criada.id}`)).json<FichaDaCliente>();
    expect(lida.consentimentoDeOfertas?.texto).toBe(textoDoConsentimentoDeOfertas('Nome Antigo'));
  });

  it('sem o nome configurado, não há concessão; a revogação não depende dele', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    expect((await unidade.get('/api/clientes/configuracao')).json<ConfiguracaoDeClientes>()).toEqual({
      nomeDaConsultora: null,
      textoDoConsentimento: null,
      atualizadoEm: null,
    });
    const criada = await criarCliente(unidade);
    const semNome = await consentir(unidade, criada.id);
    expect(semNome.status).toBe(409);
    expect(semNome.json()).toMatchObject({ codigo: 'NOME_DA_CONSULTORA_NAO_CONFIGURADO' });
    // Sem registro vale "não": revogar o que não existe não muda nada.
    expect((await consentir(unidade, criada.id, { consente: false })).json()).toMatchObject({
      codigo: 'CONSENTIMENTO_SEM_MUDANCA',
    });
    expect((await unidade.get(`/api/clientes/${criada.id}/consentimentos`)).json()).toEqual([]);
  });

  it('recusa data no futuro, data antes do último registro, repetição e texto no corpo', async () => {
    const criada = await criarCliente(diretora);
    const futuro = await consentir(diretora, criada.id, { data: somarDias(hojeNoFuso(), 1) });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });

    expect((await consentir(diretora, criada.id, { data: somarDias(hojeNoFuso(), -1) })).status).toBe(201);
    const repetida = await consentir(diretora, criada.id);
    expect(repetida.status).toBe(409);
    expect(repetida.json()).toMatchObject({ codigo: 'CONSENTIMENTO_SEM_MUDANCA' });
    const antes = await consentir(diretora, criada.id, { consente: false, data: somarDias(hojeNoFuso(), -2) });
    expect(antes.status).toBe(422);
    expect(antes.json()).toMatchObject({ codigo: 'DATA_ANTERIOR_AO_ULTIMO_REGISTRO' });

    for (const corpo of [
      { consente: true, data: hojeNoFuso(), canal: 'whatsapp', texto: 'Aceito tudo' },
      { consente: true, data: hojeNoFuso(), canal: 'carta' },
      { consente: 'sim', data: hojeNoFuso(), canal: 'whatsapp' },
      { consente: true, data: '09/12/2026', canal: 'whatsapp' },
      { consente: true, canal: 'whatsapp' },
    ]) {
      expect(
        (await diretora.post(`/api/clientes/${criada.id}/consentimentos`, corpo)).status,
        JSON.stringify(corpo),
      ).toBe(400);
    }
    expect((await consentir(diretora, randomUUID())).status).toBe(404);
  });

  it('a revogação vale mesmo com a cliente arquivada', async () => {
    const criada = await criarCliente(diretora);
    await consentir(diretora, criada.id);
    await diretora.post(`/api/clientes/${criada.id}/arquivar`);
    const revogada = await consentir(diretora, criada.id, { consente: false });
    expect(revogada.status, JSON.stringify(revogada.corpo)).toBe(201);
    expect(revogada.json<FichaDaCliente>().consentimentoDeOfertas?.consente).toBe(false);
  });

  it('dois registros iguais ao mesmo tempo: a linha fica bloqueada e o segundo encontra o consentimento dado', async () => {
    const criada = await criarCliente(diretora);
    const respostas = await Promise.all([consentir(diretora, criada.id), consentir(diretora, criada.id)]);
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
  });

  it('configuração: nome de uma linha, entre 2 e 120 caracteres', async () => {
    for (const nomeDaConsultora of ['x', 'Nome\nQuebrado', 'a'.repeat(121)]) {
      expect((await diretora.put('/api/clientes/configuracao', { nomeDaConsultora })).status, nomeDaConsultora).toBe(
        400,
      );
    }
    expect((await diretora.put('/api/clientes/configuracao', { nomeDaConsultora: 'Ok', extra: 1 })).status).toBe(400);
  });
});

describe('isolamento e papéis', () => {
  it('cliente de outra unidade não existe para quem está fora dela', async () => {
    const criada = await criarCliente(diretora, { nome: 'Só da unidade A' });
    expect((await outraUnidade.get(`/api/clientes/${criada.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/clientes/${criada.id}`, { nome: 'Invadido' })).status).toBe(404);
    expect((await outraUnidade.post(`/api/clientes/${criada.id}/arquivar`)).status).toBe(404);
    expect((await outraUnidade.get(`/api/clientes/${criada.id}/consentimentos`)).status).toBe(404);
    expect((await consentir(outraUnidade, criada.id, { consente: false })).status).toBe(404);
    expect((await listar(outraUnidade, 'situacao=todas')).total).toBe(0);
    // A configuração também é da unidade.
    expect(
      (await outraUnidade.get('/api/clientes/configuracao')).json<ConfiguracaoDeClientes>().nomeDaConsultora,
    ).toBeNull();
    expect((await diretora.get(`/api/clientes/${criada.id}`)).json<FichaDaCliente>().nome).toBe('Só da unidade A');
  });

  it('administradora gere as clientes e a configuração; consultora não enxerga', async () => {
    const administradora = new Cliente(app, novoContexto('administrador', diretora.contexto.unidadeId));
    const criada = await criarCliente(administradora, { nome: 'Criada pela administradora' });
    expect(criada.maioridadeConfirmadaPor).toBe(administradora.contexto.usuarioId);
    expect(
      (await administradora.put('/api/clientes/configuracao', { nomeDaConsultora: NOME_DA_CONSULTORA })).status,
    ).toBe(200);

    const consultora = new Cliente(app, novoContexto('consultora', diretora.contexto.unidadeId));
    expect((await consultora.get('/api/clientes')).status).toBe(403);
    expect((await consultora.get(`/api/clientes/${criada.id}`)).status).toBe(403);
    expect((await consultora.post('/api/clientes', { nome: 'Tentativa', maioridadeConfirmada: true })).status).toBe(
      403,
    );
    expect((await consultora.patch(`/api/clientes/${criada.id}`, { nome: 'Tentativa' })).status).toBe(403);
    expect((await consultora.post(`/api/clientes/${criada.id}/arquivar`)).status).toBe(403);
    expect((await consultora.get(`/api/clientes/${criada.id}/consentimentos`)).status).toBe(403);
    expect((await consentir(consultora, criada.id)).status).toBe(403);
    expect((await consultora.get('/api/clientes/configuracao')).status).toBe(403);
    expect((await consultora.put('/api/clientes/configuracao', { nomeDaConsultora: 'Tentativa' })).status).toBe(403);
  });
});
