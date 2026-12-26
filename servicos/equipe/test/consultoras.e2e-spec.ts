/**
 * Cadastro de consultoras: regras de negócio, validação, histórico, papéis e isolamento entre unidades.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Alteracao, Consultora, Pagina, ResumoConsultoras } from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirEquipe } from './utilitarios.js';

let app: NestFastifyApplication;
let diretoraA: Cliente;
let diretoraB: Cliente;

beforeAll(async () => {
  app = await subirEquipe();
  diretoraA = new Cliente(app, novoContexto('diretora'));
  diretoraB = new Cliente(app, novoContexto('diretora'));
});

afterAll(async () => {
  await app?.close();
});

async function criarConsultora(cliente: Cliente, dados: Record<string, unknown>): Promise<Consultora> {
  const resposta = await cliente.post('/api/consultoras', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Consultora>();
}

describe('cadastro', () => {
  it('cria, normaliza, busca, edita, arquiva e reativa', async () => {
    const criada = await criarConsultora(diretoraA, {
      nome: '  Beltrana  ',
      codigoMk: 'lu001',
      telefone: '(11) 98888-7777',
      email: 'Beltrana@Exemplo.test',
      statusOficial: 'a3',
    });
    expect(criada).toMatchObject({
      nome: 'Beltrana',
      codigoMk: 'LU001',
      telefone: '11988887777',
      email: 'beltrana@exemplo.test',
      statusOficial: 'A3',
      arquivadaEm: null,
    });
    expect((await diretoraA.get(`/api/consultoras/${criada.id}`)).json<Consultora>().id).toBe(criada.id);
    const editada = await diretoraA.patch(`/api/consultoras/${criada.id}`, { nome: 'Beltrana de Tal' });
    expect(editada.json<Consultora>().nome).toBe('Beltrana de Tal');

    const arquivada = await diretoraA.post(`/api/consultoras/${criada.id}/arquivar`);
    expect(arquivada.json<Consultora>().arquivadaEm).not.toBeNull();
    const ativas = await diretoraA.get('/api/consultoras?busca=Beltrana');
    expect(ativas.json<Pagina<Consultora>>().itens.map((c) => c.id)).not.toContain(criada.id);
    const arquivadas = await diretoraA.get('/api/consultoras?situacao=arquivadas&busca=Beltrana');
    expect(arquivadas.json<Pagina<Consultora>>().itens.map((c) => c.id)).toContain(criada.id);
    expect((await diretoraA.post(`/api/consultoras/${criada.id}/reativar`)).json<Consultora>().arquivadaEm).toBeNull();
  });

  it('mudar o nome não apaga o histórico: o histórico registra quem mudou (nome do token) e o quê', async () => {
    const criada = await criarConsultora(diretoraA, { nome: 'Fernanda' });
    await diretoraA.patch(`/api/consultoras/${criada.id}`, { nome: 'Fernanda Silber' });
    const historico = (await diretoraA.get(`/api/consultoras/${criada.id}/historico`)).json<Alteracao[]>();
    expect(historico.map((h) => h.operacao)).toEqual(['UPDATE', 'INSERT']);
    const [alteracao] = historico;
    expect(alteracao?.camposAlterados).toEqual(['nome']);
    expect(alteracao?.dadosAnteriores?.['nome']).toBe('Fernanda');
    expect(alteracao?.dadosNovos?.['nome']).toBe('Fernanda Silber');
    expect(alteracao?.usuario).toEqual({ id: diretoraA.contexto.usuarioId, nome: 'Diretora Teste' });
    expect(alteracao?.dadosNovos).not.toHaveProperty('unidadeId');
  });

  it('código MK é único dentro da unidade, mas pode repetir em outra unidade', async () => {
    await criarConsultora(diretoraA, { nome: 'Janaína', codigoMk: 'JA777' });
    const repetida = await diretoraA.post('/api/consultoras', { nome: 'Outra Janaína', codigoMk: 'ja777' });
    expect(repetida.status).toBe(409);
    expect(repetida.json()).toMatchObject({ codigo: 'CODIGO_MK_DUPLICADO' });
    await criarConsultora(diretoraB, { nome: 'Janaína B', codigoMk: 'JA777' });
  });

  it('iniciadora precisa ser da mesma unidade e não pode ser a própria consultora', async () => {
    const daA = await criarConsultora(diretoraA, { nome: 'Iniciadora A' });
    const daB = await criarConsultora(diretoraB, { nome: 'Iniciadora B' });
    const cruzada = await diretoraA.post('/api/consultoras', { nome: 'Tayara', iniciadoraId: daB.id });
    expect(cruzada.status).toBe(422);
    expect(cruzada.json()).toMatchObject({ codigo: 'INICIADORA_INVALIDA' });
    const valida = await criarConsultora(diretoraA, { nome: 'Tayara', iniciadoraId: daA.id });
    expect(valida.iniciadora).toEqual({ id: daA.id, nome: 'Iniciadora A' });
    expect((await diretoraA.patch(`/api/consultoras/${valida.id}`, { iniciadoraId: valida.id })).status).toBe(422);
  });

  it('validação devolve erros por campo e recusa campos que o cliente não controla', async () => {
    const resposta = await diretoraA.post('/api/consultoras', {
      nome: 'P',
      email: 'nao-e-email',
      unidadeId: diretoraB.contexto.unidadeId,
    });
    expect(resposta.status).toBe(400);
    const corpo = resposta.json<{ codigo: string; erros: { campo: string }[] }>();
    expect(corpo.codigo).toBe('VALIDACAO');
    expect(corpo.erros.length).toBeGreaterThan(0);
  });

  it('busca trata % e _ como texto (não como curinga) e a paginação tem limite', async () => {
    const cliente = new Cliente(app, novoContexto('diretora'));
    await criarConsultora(cliente, { nome: 'Priscila 100%' });
    await criarConsultora(cliente, { nome: 'Priscila 1000' });
    const resposta = await cliente.get(`/api/consultoras?busca=${encodeURIComponent('100%')}`);
    expect(resposta.json<Pagina<Consultora>>().itens.map((c) => c.nome)).toEqual(['Priscila 100%']);
    expect((await cliente.get('/api/consultoras?tamanhoPagina=1000')).status).toBe(400);
  });

  it('busca em lote por IDs (para outras telas mostrarem o nome), só dentro da unidade', async () => {
    const cliente = new Cliente(app, novoContexto('diretora'));
    const ana = await criarConsultora(cliente, { nome: 'Ana' });
    const bia = await criarConsultora(cliente, { nome: 'Bia' });
    await criarConsultora(cliente, { nome: 'Carla' });
    await cliente.post(`/api/consultoras/${bia.id}/arquivar`);
    const deOutra = await criarConsultora(diretoraB, { nome: 'De outra unidade' });

    const ids = [ana.id, bia.id, deOutra.id].join(',');
    const lote = (await cliente.get(`/api/consultoras?ids=${ids}&situacao=todas`)).json<Pagina<Consultora>>();
    expect(lote.itens.map((c) => c.nome)).toEqual(['Ana', 'Bia']);
    // Sem situacao=todas, vale o padrão (só ativas).
    const ativas = (await cliente.get(`/api/consultoras?ids=${ids}`)).json<Pagina<Consultora>>();
    expect(ativas.itens.map((c) => c.nome)).toEqual(['Ana']);

    expect((await cliente.get('/api/consultoras?ids=')).status).toBe(400);
    expect((await cliente.get(`/api/consultoras?ids=${ana.id},nao-e-id`)).status).toBe(400);
    const demais = Array.from({ length: 101 }, () => ana.id).join(',');
    expect((await cliente.get(`/api/consultoras?ids=${demais}`)).status).toBe(400);
  });

  it('filtra por um ou mais status (ativas = A1, A2 e A3) e por "A confirmar"', async () => {
    const cliente = new Cliente(app, novoContexto('diretora'));
    for (const [nome, statusOficial] of [
      ['Em A1', 'A1'],
      ['Em A3', 'A3'],
      ['Em P1', 'P1'],
      ['Terminada', 'T'],
    ] as const) {
      await criarConsultora(cliente, { nome, statusOficial });
    }
    await criarConsultora(cliente, { nome: 'Sem status' });
    const nomes = async (status: string) =>
      (await cliente.get(`/api/consultoras?status=${status}`)).json<Pagina<Consultora>>().itens.map((c) => c.nome);

    expect(await nomes('A3')).toEqual(['Em A3']);
    expect(await nomes('A1,A2,A3')).toEqual(['Em A1', 'Em A3']);
    expect(await nomes('A_CONFIRMAR,t')).toEqual(['Sem status', 'Terminada']);
    expect((await cliente.get('/api/consultoras?status=A1,')).status).toBe(400);
  });

  it('ordena a base inteira pelo cabeçalho, não só a página aberta, com os vazios no fim', async () => {
    const cliente = new Cliente(app, novoContexto('diretora'));
    for (const [nome, statusOficial, codigoMk] of [
      ['Gabi', 'A3', 'MK007'],
      ['Ana', 'A1', 'MK003'],
      ['Eva', 'P3', undefined],
      ['Bia', 'P2', 'MK001'],
      ['Fabi', undefined, 'MK002'],
      ['Carla', 'A1', undefined],
      ['Dani', 'P2', 'MK005'],
    ] as const) {
      await criarConsultora(cliente, { nome, statusOficial, codigoMk });
    }
    await criarConsultora(diretoraB, { nome: 'Aaa de outra unidade', statusOficial: 'P3' });
    const nomes = async (consulta: string) =>
      (await cliente.get(`/api/consultoras?${consulta}`)).json<Pagina<Consultora>>().itens.map((c) => c.nome);

    // Decrescente pelo status, três por página: o empate segue pelo nome, e quem não tem status fica no fim.
    const porStatus = 'ordenarPor=statusOficial&sentido=decrescente&tamanhoPagina=3';
    expect(await nomes(`${porStatus}&pagina=1`)).toEqual(['Eva', 'Bia', 'Dani']);
    expect(await nomes(`${porStatus}&pagina=2`)).toEqual(['Gabi', 'Ana', 'Carla']);
    expect(await nomes(`${porStatus}&pagina=3`)).toEqual(['Fabi']);
    expect(await nomes('ordenarPor=statusOficial&tamanhoPagina=100')).toEqual([
      'Ana',
      'Carla',
      'Gabi',
      'Bia',
      'Dani',
      'Eva',
      'Fabi',
    ]);
    expect(await nomes('ordenarPor=codigoMk&sentido=decrescente')).toEqual([
      'Gabi',
      'Dani',
      'Ana',
      'Fabi',
      'Bia',
      'Carla',
      'Eva',
    ]);
    expect(await nomes('ordenarPor=nome&sentido=decrescente')).toEqual([
      'Gabi',
      'Fabi',
      'Eva',
      'Dani',
      'Carla',
      'Bia',
      'Ana',
    ]);
    // Sem ordenarPor, a ordem de sempre (nome).
    expect(await nomes('sentido=decrescente')).toEqual(['Ana', 'Bia', 'Carla', 'Dani', 'Eva', 'Fabi', 'Gabi']);

    expect((await cliente.get('/api/consultoras?ordenarPor=telefone')).status).toBe(400);
    expect((await cliente.get('/api/consultoras?ordenarPor=nome&sentido=desc')).status).toBe(400);
  });

  it('resumo conta por status oficial ("A confirmar" = sem status)', async () => {
    const cliente = new Cliente(app, novoContexto('diretora'));
    await criarConsultora(cliente, { nome: 'Com status', statusOficial: 'A3' });
    await criarConsultora(cliente, { nome: 'Sem status' });
    const resumo = (await cliente.get('/api/consultoras/resumo')).json<ResumoConsultoras>();
    expect(resumo.total).toBe(2);
    expect(resumo.porStatus).toEqual(
      expect.arrayContaining([
        { status: 'A3', quantidade: 1 },
        { status: null, quantidade: 1 },
      ]),
    );
  });
});

describe('isolamento entre unidades', () => {
  it('a diretora de outra unidade não vê, não lista, não edita e não vê histórico (404, como se não existisse)', async () => {
    const segredo = await criarConsultora(diretoraA, { nome: 'Somente da Unidade A' });
    expect((await diretoraB.get(`/api/consultoras/${segredo.id}`)).status).toBe(404);
    expect((await diretoraB.patch(`/api/consultoras/${segredo.id}`, { nome: 'Invadida' })).status).toBe(404);
    expect((await diretoraB.post(`/api/consultoras/${segredo.id}/arquivar`)).status).toBe(404);
    expect((await diretoraB.get(`/api/consultoras/${segredo.id}/historico`)).status).toBe(404);
    const lista = await diretoraB.get('/api/consultoras?situacao=todas&tamanhoPagina=100');
    expect(lista.json<Pagina<Consultora>>().itens.map((c) => c.id)).not.toContain(segredo.id);
    expect((await diretoraA.get(`/api/consultoras/${segredo.id}`)).json<Consultora>().nome).toBe(
      'Somente da Unidade A',
    );
  });
});

describe('papéis', () => {
  it('consultora não acessa o cadastro da equipe', async () => {
    const consultora = new Cliente(app, novoContexto('consultora', diretoraA.contexto.unidadeId));
    const lista = await consultora.get('/api/consultoras');
    expect(lista.status).toBe(403);
    expect(lista.json()).toMatchObject({ codigo: 'SEM_PERMISSAO' });
    expect((await consultora.post('/api/consultoras', { nome: 'Tentativa' })).status).toBe(403);
  });

  it('administrador gerencia consultoras; papel desconhecido não tem acesso nenhum', async () => {
    const administrador = new Cliente(app, novoContexto('administrador', diretoraA.contexto.unidadeId));
    expect((await administrador.post('/api/consultoras', { nome: 'Criada pelo admin' })).status).toBe(201);
    const desconhecido = new Cliente(app, novoContexto('owner', diretoraA.contexto.unidadeId));
    expect((await desconhecido.get('/api/consultoras')).status).toBe(403);
  });
});
