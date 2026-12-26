/**
 * O sistema inteiro, pela porta da frente (gateway), como a web e o app usam.
 */
import { randomInt, randomUUID } from 'node:crypto';
import {
  type AplicacaoDeRoteiro,
  type ConversaoDePotencial,
  type ExportacaoDoServico,
  hojeNoFuso,
  mesDoDia,
  textoDoConsentimentoDeOfertas,
  type Cliente,
  type Compromisso,
  type Consultora,
  type Curso,
  type EnvelopeDeEvento,
  type InclusaoDosCursosOficiais,
  type Marco,
  type MesDeMetas,
  type Pagina,
  type PedidoDeTitular,
  type PlanoIndividual,
  type Produto,
  type RegistroDeCurso,
  type ResumoDasVendas,
  type ResumoDosCursos,
  type ResumoTarefas,
  type Roteiro,
  type Tarefa,
  type Trilha,
  type Venda,
} from '@central/contratos';
import { RegistroImutavelS3 } from '@central/nucleo/registro-imutavel';
import amqp from 'amqplib';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { APLICACAO_NO_S3, BUCKET_DO_REGISTRO } from '../../../servicos/identidade/test/servidor-s3.js';
import { rodarAsManutencoes, tabelasComAsMarcas } from './eliminacao.js';
import { convidar, Navegador, type Resposta, type Sistema, subirSistema } from './sistema.js';

let sistema: Sistema;

beforeAll(async () => {
  sistema = await subirSistema();
});

afterAll(async () => {
  await sistema?.parar();
});

describe('primeiro acesso e uso básico', () => {
  it('diretora criada pelo script define a senha, entra e gerencia consultoras pelo gateway', async () => {
    const { diretora } = await sistema.criarUnidade();
    const criada = await diretora.post('/api/consultoras', {
      nome: 'Beltrana',
      codigoMk: 'pp001',
      statusOficial: 'a3',
    });
    expect(criada.status).toBe(201);
    expect(criada.json<Consultora>()).toMatchObject({ nome: 'Beltrana', codigoMk: 'PP001', statusOficial: 'A3' });
    const lista = await diretora.get('/api/consultoras');
    expect(lista.json<Pagina<Consultora>>().itens.map((c) => c.nome)).toContain('Beltrana');
    const historico = await diretora.get(`/api/consultoras/${criada.json<Consultora>().id}/historico`);
    expect(historico.json<{ usuario: { nome: string } }[]>()[0]?.usuario.nome).toBe('Diretora Ponta a Ponta');
  });

  it('cadastro aberto continua desligado pela porta da frente', async () => {
    const r = await new Navegador(sistema.gateway).post('/api/auth/sign-up/email', {
      name: 'Intrusa',
      email: 'intrusa@exemplo.test',
      password: 'senha-de-teste-bem-longa',
    });
    expect(r.status).toBe(404);
  });

  it('sem login, a API de consultoras responde 401; depois de sair, o cookie antigo não vale mais', async () => {
    expect((await new Navegador(sistema.gateway).get('/api/consultoras')).status).toBe(401);
    const { diretora } = await sistema.criarUnidade();
    const cookieAntigo = diretora.cookie;
    expect((await diretora.get('/api/consultoras')).status).toBe(200);
    expect((await diretora.post('/api/auth/sign-out')).status).toBe(200);
    const reaproveitado = new Navegador(sistema.gateway);
    reaproveitado.cookie = cookieAntigo;
    expect((await reaproveitado.get('/api/consultoras')).status).toBe(401);
  });
});

describe('isolamento e papéis através dos serviços', () => {
  it('uma unidade não enxerga a consultora da outra', async () => {
    const a = await sistema.criarUnidade();
    const b = await sistema.criarUnidade();
    const segredo = (await a.diretora.post('/api/consultoras', { nome: 'Só da A' })).json<Consultora>();
    expect((await b.diretora.get(`/api/consultoras/${segredo.id}`)).status).toBe(404);
    expect((await b.diretora.patch(`/api/consultoras/${segredo.id}`, { nome: 'Invadida' })).status).toBe(404);
  });

  it('consultora não vê a equipe; administrador gerencia; removido perde o acesso na hora', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const { pessoa: consultora } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await consultora.get('/api/consultoras')).status).toBe(403);
    expect((await consultora.get(`/api/auth/organization/list-members?organizationId=${unidadeId}`)).status).toBe(403);

    const { pessoa: administrador, email } = await convidar(sistema.gateway, diretora, unidadeId, 'administrador');
    expect((await administrador.post('/api/consultoras', { nome: 'Do admin' })).status).toBe(201);
    const remover = await diretora.post('/api/auth/organization/remove-member', {
      memberIdOrEmail: email,
      organizationId: unidadeId,
    });
    expect(remover.status).toBe(200);
    const depois = await administrador.get('/api/consultoras');
    expect(depois.status).toBe(403);
    expect(depois.json()).toMatchObject({ codigo: 'SEM_ACESSO_A_UNIDADE' });
  });

  it('trocar a unidade ativa para uma alheia não dá acesso a nada', async () => {
    const a = await sistema.criarUnidade();
    const b = await sistema.criarUnidade();
    expect((await b.diretora.post('/api/auth/organization/set-active', { organizationId: a.unidadeId })).status).toBe(
      403,
    );
    const r = await b.diretora.get('/api/consultoras');
    expect(r.status).toBe(403);
    expect(r.json()).toMatchObject({ codigo: 'UNIDADE_NAO_SELECIONADA' });
  });
});

describe('tarefas (serviço de execução) pela porta da frente', () => {
  it('o responsável padrão é a pessoa da sessão; consultora e outra unidade não enxergam', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const sessao = (await diretora.get('/api/auth/get-session')).json<{ user: { id: string } }>();
    const criada = await diretora.post('/api/tarefas', { titulo: 'Ligar para a Beltrana', prioridade: 'alta' });
    expect(criada.status).toBe(201);
    const tarefa = criada.json<Tarefa>();
    expect(tarefa).toMatchObject({ estado: 'pendente', prioridade: 'alta', responsavelId: sessao.user.id });

    const concluida = await diretora.post(`/api/tarefas/${tarefa.id}/conclusao`, { resultado: 'Combinado o retorno' });
    expect(concluida.json<Tarefa>()).toMatchObject({ estado: 'concluida', resultado: 'Combinado o retorno' });
    expect((await diretora.get('/api/tarefas/resumo')).json<ResumoTarefas>().concluidasNoMes).toBe(1);

    const { pessoa: consultora } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await consultora.get('/api/tarefas')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/tarefas/${tarefa.id}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/tarefas')).status).toBe(401);
  });
});

describe('agenda (serviço de execução) pela porta da frente', () => {
  it('o compromisso é da pessoa da sessão e aparece no período e na consultora; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const sessao = (await diretora.get('/api/auth/get-session')).json<{ user: { id: string } }>();
    const consultora = (await diretora.post('/api/consultoras', { nome: 'Beltrana' })).json<Consultora>();
    const criado = await diretora.post('/api/agenda', {
      titulo: 'Entrevista de início da Beltrana',
      tipo: 'entrevista_de_inicio',
      data: '2026-12-10',
      horaInicio: '14:00',
      vinculo: { tipo: 'consultora', id: consultora.id },
    });
    expect(criado.status).toBe(201);
    const compromisso = criado.json<Compromisso>();
    expect(compromisso).toMatchObject({ estado: 'agendado', horaInicio: '14:00', responsavelId: sessao.user.id });

    // Critério da tela 08: "abrir uma consultora mostra seus eventos".
    const daConsultora = await diretora.get(`/api/agenda?vinculoTipo=consultora&vinculoId=${consultora.id}`);
    expect(daConsultora.json<Pagina<Compromisso>>().itens.map((c) => c.id)).toEqual([compromisso.id]);
    expect((await diretora.get('/api/agenda?de=2026-12-01&ate=2026-12-31')).json<Pagina<Compromisso>>().total).toBe(1);

    const { pessoa } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await pessoa.get('/api/agenda')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/agenda/${compromisso.id}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/agenda')).status).toBe(401);
  });
});

describe('Universidade MK (serviço de desenvolvimento) pela porta da frente', () => {
  it('a diretora inclui os oficiais e marca a conclusão de uma consultora; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const fulana = (await diretora.post('/api/consultoras', { nome: 'Fulana' })).json<Consultora>();
    const beltrana = (await diretora.post('/api/consultoras', { nome: 'Beltrana' })).json<Consultora>();

    const inclusao = await diretora.post('/api/cursos/oficiais');
    expect(inclusao.status).toBe(200);
    const oficiais = inclusao.json<InclusaoDosCursosOficiais>().incluidos;
    expect(oficiais).toHaveLength(7);
    const [curso] = oficiais as [Curso, ...Curso[]];

    // Sem data, a conclusão vale hoje: entra no indicador do mês.
    const registro = await diretora.put(`/api/cursos/${curso.id}/registros/${fulana.id}`, { status: 'concluido' });
    expect(registro.status).toBe(200);
    expect(registro.json<RegistroDeCurso>()).toMatchObject({ cursoId: curso.id, consultoraId: fulana.id });

    // Sem registro é ausência de linha: a Beltrana não volta na lista.
    const registros = await diretora.get(`/api/cursos/${curso.id}/registros?consultoraIds=${fulana.id},${beltrana.id}`);
    expect(registros.json<RegistroDeCurso[]>().map((r) => [r.consultoraId, r.status])).toEqual([
      [fulana.id, 'concluido'],
    ]);
    expect((await diretora.get('/api/cursos/resumo')).json<ResumoDosCursos>()).toEqual({
      cursosAtivos: 7,
      concluidosNoMes: 1,
    });

    const { pessoa: consultora } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await consultora.get('/api/cursos')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/cursos/${curso.id}`)).status).toBe(404);
    expect(
      (await outra.diretora.put(`/api/cursos/${curso.id}/registros/${fulana.id}`, { status: 'nao_realizado' })).status,
    ).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/cursos')).status).toBe(401);
  });
});

describe('Metas (serviço de desenvolvimento) pela porta da frente', () => {
  it('a diretora grava as metas, fecha o mês e cadastra um marco; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    // Mês passado fixo: pontos e fechamento são recusados em mês futuro.
    const mes = '2026-01';

    const gravado = await diretora.put(`/api/metas/${mes}`, { metaPontos: 1000, metaInicios: 5, pontos: 800 });
    expect(gravado.status).toBe(200);
    expect(gravado.json<MesDeMetas>()).toMatchObject({ mes, metaPontos: 1000, metaInicios: 5, pontos: 800 });

    const fechado = await diretora.post(`/api/metas/${mes}/fechamento`, { inicios: 3, ativas: 10, a3: 4 });
    expect(fechado.status).toBe(200);
    expect(fechado.json<MesDeMetas>()).toMatchObject({ inicios: 3, ativas: 10, a3: 4, pontos: 800 });
    expect(fechado.json<MesDeMetas>().fechadoEm).not.toBeNull();
    // Mês fechado não muda até ser reaberto.
    expect((await diretora.put(`/api/metas/${mes}`, { metaPontos: 2000 })).status).toBe(409);
    const historico = await diretora.get(`/api/metas?de=${mes}&ate=${mes}`);
    expect(historico.json<MesDeMetas[]>().map((m) => [m.mes, m.inicios])).toEqual([[mes, 3]]);

    const marco = await diretora.post('/api/metas/marcos', { nome: 'Unidade com 50 ativas' });
    expect(marco.status).toBe(201);
    const { id: marcoId } = marco.json<Marco>();

    const { pessoa: consultora } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await consultora.get(`/api/metas/${mes}`)).status).toBe(403);
    const outra = await sistema.criarUnidade();
    // Cada unidade tem o próprio mês: a outra vê o mês vazio, não o desta.
    expect((await outra.diretora.get(`/api/metas/${mes}`)).json<MesDeMetas>()).toMatchObject({
      metaPontos: null,
      fechadoEm: null,
    });
    expect((await outra.diretora.get(`/api/metas/marcos/${marcoId}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get(`/api/metas/${mes}`)).status).toBe(401);
  });
});

describe('Trilhas individuais (serviço de desenvolvimento) pela porta da frente', () => {
  it('a diretora monta a trilha, cria o plano de uma consultora e registra o que ela fez; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const fulana = (await diretora.post('/api/consultoras', { nome: 'Fulana' })).json<Consultora>();

    const criada = await diretora.post('/api/trilhas', { nome: 'Primeiros 30 dias' });
    expect(criada.status).toBe(201);
    const { id: trilhaId } = criada.json<Trilha>();
    await diretora.post(`/api/trilhas/${trilhaId}/etapas`, { tema: 'Dia 1', link: 'https://exemplo.com/aula-1' });
    const trilha = (await diretora.post(`/api/trilhas/${trilhaId}/etapas`, { tema: 'Dia 2' })).json<Trilha>();
    expect(trilha.etapas.map((etapa) => etapa.tema)).toEqual(['Dia 1', 'Dia 2']);

    const criado = await diretora.post('/api/trilhas/planos', { consultoraId: fulana.id, trilhaId });
    expect(criado.status).toBe(201);
    const plano = criado.json<PlanoIndividual>();
    const [primeira] = plano.etapas as [PlanoIndividual['etapas'][0]];
    // Sem data no futuro: o dia de início do plano (hoje) vale como "assistiu".
    const registro = await diretora.put(`/api/trilhas/planos/${plano.id}/etapas/${primeira.id}/registro`, {
      assistidoEm: plano.inicio,
    });
    expect(registro.status).toBe(200);
    expect(registro.json<PlanoIndividual>().etapas[0]).toMatchObject({ assistidoEm: plano.inicio, executadoEm: null });
    const daConsultora = await diretora.get(`/api/trilhas/planos?consultoraId=${fulana.id}`);
    expect(daConsultora.json<PlanoIndividual[]>().map((p) => p.id)).toEqual([plano.id]);

    const { pessoa: consultora } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await consultora.get('/api/trilhas')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/trilhas/${trilhaId}`)).status).toBe(404);
    expect((await outra.diretora.get(`/api/trilhas/planos/${plano.id}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/trilhas/planos')).status).toBe(401);
  });
});

describe('Passo a passo (serviço de execução) pela porta da frente', () => {
  it('o roteiro aplicado a um potencial continua com ele depois da conversão em consultora; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const potencial = await diretora.post('/api/potenciais', {
      nome: 'Potencial do Roteiro',
      maioridadeConfirmada: true,
    });
    expect(potencial.status, JSON.stringify(potencial.corpo)).toBe(201);
    const potencialId = potencial.json<{ id: string }>().id;

    const criado = await diretora.post('/api/roteiros', { nome: 'Potencial → início' });
    expect(criado.status).toBe(201);
    const { id: roteiroId } = criado.json<Roteiro>();
    await diretora.post(`/api/roteiros/${roteiroId}/etapas`, {
      titulo: 'Primeiro contato',
      quemFaz: 'diretora',
      prazoEmDias: 0,
    });
    await diretora.post(`/api/roteiros/${roteiroId}/etapas`, {
      titulo: 'Apresentação',
      quemFaz: 'diretora',
      prazoEmDias: 3,
    });
    const vinculo = { tipo: 'potencial', id: potencialId };
    const aplicada = await diretora.post(`/api/roteiros/${roteiroId}/aplicacoes`, { vinculo });
    expect(aplicada.status, JSON.stringify(aplicada.corpo)).toBe(201);
    const aplicacao = aplicada.json<AplicacaoDeRoteiro>();
    const [primeira, segunda] = aplicacao.etapas as [Tarefa, Tarefa];
    expect((await diretora.post(`/api/tarefas/${primeira.id}/conclusao`, {})).status).toBe(200);

    const convertido = await diretora.post(`/api/potenciais/${potencialId}/conversao`, { modo: 'criar' });
    expect(convertido.status, JSON.stringify(convertido.corpo)).toBe(200);
    const consultoraId = convertido.json<ConversaoDePotencial>().consultora.id;

    // A execução não fica sabendo da conversão: o passo a passo e as etapas seguem ligados ao potencial, como as
    // tarefas avulsas dele, e o andamento continua.
    const depois = (await diretora.get(`/api/roteiros/aplicacoes/${aplicacao.id}`)).json<AplicacaoDeRoteiro>();
    expect(depois).toMatchObject({ vinculo, estado: 'ativa', progresso: { total: 2, concluidas: 1 } });
    expect(depois.etapas.map((etapa) => etapa.vinculo)).toEqual([vinculo, vinculo]);
    expect((await diretora.post(`/api/tarefas/${segunda.id}/conclusao`, {})).status).toBe(200);
    const doPotencial = await diretora.get(
      `/api/roteiros/aplicacoes?estado=todas&vinculoTipo=potencial&vinculoId=${potencialId}`,
    );
    expect(doPotencial.json<AplicacaoDeRoteiro[]>().map((item) => [item.id, item.estado])).toEqual([
      [aplicacao.id, 'concluida'],
    ]);

    // A exportação da pessoa (o potencial e a consultora em que ele se converteu) traz o passo a passo e as etapas.
    const exportacao = await diretora.get(
      `/api/titulares/execucao/dados?consultoraId=${consultoraId}&potencialId=${potencialId}`,
    );
    expect(exportacao.status).toBe(200);
    const tarefas = exportacao.json<ExportacaoDoServico>().secoes.find((secao) => secao.assunto === 'tarefas');
    expect(tarefas?.registros.map((registro) => registro.id).sort()).toEqual(
      [aplicacao.id, primeira.id, segunda.id].sort(),
    );

    const { pessoa: consultora } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await consultora.get('/api/roteiros')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/roteiros/${roteiroId}`)).status).toBe(404);
    expect((await outra.diretora.get(`/api/roteiros/aplicacoes/${aplicacao.id}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/roteiros/aplicacoes')).status).toBe(401);
  });
});

describe('Clientes (serviço de execução) pela porta da frente', () => {
  it('a diretora cadastra a cliente e registra o consentimento com quem registrou; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const sessao = (await diretora.get('/api/auth/get-session')).json<{ user: { id: string } }>();
    const criada = await diretora.post('/api/clientes', {
      nome: 'Cliente Ponta a Ponta',
      necessidades: ['hidratacao'],
      maioridadeConfirmada: true,
    });
    expect(criada.status).toBe(201);
    const cliente = criada.json<Cliente>();
    expect(cliente.maioridadeConfirmadaPor).toBe(sessao.user.id);

    const configurada = await diretora.put('/api/clientes/configuracao', { nomeDaConsultora: 'Consultora Exemplo' });
    expect(configurada.status).toBe(200);
    const consentimento = await diretora.post(`/api/clientes/${cliente.id}/consentimentos`, {
      consente: true,
      data: hojeNoFuso(),
      canal: 'whatsapp',
    });
    expect(consentimento.status).toBe(201);
    expect(consentimento.json<Cliente>().consentimentoDeOfertas).toMatchObject({
      texto: textoDoConsentimentoDeOfertas('Consultora Exemplo'),
      registradoPor: sessao.user.id,
      registradoPorNome: 'Diretora Ponta a Ponta',
    });

    const { pessoa } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await pessoa.get('/api/clientes')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/clientes/${cliente.id}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/clientes')).status).toBe(401);
  });
});

describe('Vendas (serviço de execução) pela porta da frente', () => {
  it('a diretora cadastra o produto, vende, recebe e vê o mês em reais; quem é de fora não enxerga', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const cliente = (
      await diretora.post('/api/clientes', { nome: 'Cliente da Venda', maioridadeConfirmada: true })
    ).json<Cliente>();
    const produto = await diretora.post('/api/produtos', {
      nome: 'Batom Ponta a Ponta',
      precoEmCentavos: 4990,
      custoEmCentavos: 2500,
    });
    expect(produto.status).toBe(201);
    const { id: produtoId } = produto.json<Produto>();

    const hoje = hojeNoFuso();
    const criada = await diretora.post('/api/vendas', {
      clienteId: cliente.id,
      data: hoje,
      itens: [{ produtoId, quantidade: 2, precoUnitarioEmCentavos: 4990, custoUnitarioEmCentavos: 2500 }],
    });
    expect(criada.status).toBe(201);
    const venda = criada.json<Venda>();
    expect(venda).toMatchObject({
      totalEmCentavos: 9980,
      situacao: 'a_receber',
      registradaPorNome: 'Diretora Ponta a Ponta',
    });
    const recebida = await diretora.post(`/api/vendas/${venda.id}/recebimentos`, { data: hoje, valorEmCentavos: 9980 });
    expect(recebida.json<Venda>().situacao).toBe('recebida');

    const resumo = (await diretora.get(`/api/vendas/resumo?mes=${mesDoDia(hoje)}`)).json<ResumoDasVendas>();
    expect(resumo).toMatchObject({
      vendidoEmCentavos: 9980,
      lucroBrutoEmCentavos: 4980,
      recebidoNoMesEmCentavos: 9980,
      aReceberEmCentavos: 0,
    });

    const { pessoa } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    expect((await pessoa.get('/api/vendas')).status).toBe(403);
    const outra = await sistema.criarUnidade();
    expect((await outra.diretora.get(`/api/vendas/${venda.id}`)).status).toBe(404);
    expect((await new Navegador(sistema.gateway).get('/api/produtos')).status).toBe(401);
  });
});

describe('eventos entre serviços', () => {
  it('consultora criada pela web vira evento no RabbitMQ, com a unidade certa', async () => {
    const conexao = await amqp.connect(inject('mensageriaUrlAdmin'));
    try {
      const canal = await conexao.createChannel();
      const { queue } = await canal.assertQueue('', { exclusive: true });
      await canal.bindQueue(queue, 'central.eventos', 'consultora.criada');
      const recebidos: EnvelopeDeEvento[] = [];
      await canal.consume(queue, (m) => {
        if (m) {
          recebidos.push(JSON.parse(m.content.toString()) as EnvelopeDeEvento);
          canal.ack(m);
        }
      });
      const { diretora, unidadeId } = await sistema.criarUnidade();
      const criada = (await diretora.post('/api/consultoras', { nome: 'Evento Ponta a Ponta' })).json<Consultora>();
      const inicio = Date.now();
      while (
        !recebidos.some((e) => (e.dados as { consultoraId: string }).consultoraId === criada.id) &&
        Date.now() - inicio < 15_000
      ) {
        await new Promise((r) => setTimeout(r, 100));
      }
      const evento = recebidos.find((e) => (e.dados as { consultoraId: string }).consultoraId === criada.id);
      expect(evento).toMatchObject({ tipo: 'consultora.criada', origem: 'equipe', unidadeId });
    } finally {
      await conexao.close();
    }
  });
});

describe('pedidos de titulares (identidade) pela porta da frente', () => {
  it('o gateway troca a sessão pelo token de contexto; só a diretora lê os pedidos da unidade', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const lista = await diretora.get('/api/titulares/identidade/pedidos');
    expect(lista.status).toBe(200);
    expect(lista.cabecalhos['cache-control']).toBe('no-store');
    expect(lista.json()).toEqual([]);

    const { pessoa: administrador } = await convidar(sistema.gateway, diretora, unidadeId, 'administrador');
    expect((await administrador.get('/api/titulares/identidade/pedidos')).status).toBe(403);
    expect((await new Navegador(sistema.gateway).get('/api/titulares/identidade/pedidos')).status).toBe(401);
  });

  it('a diretora registra a eliminação de quem tem conta: o acesso da pessoa cai na hora', async () => {
    const { diretora, unidadeId } = await sistema.criarUnidade();
    const { pessoa, email } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
    const contaId = (await pessoa.get('/api/auth/get-session')).json<{ user: { id: string } }>().user.id;
    const corpo = { tipo: 'eliminacao', pessoa: { contaId }, identidadeConfirmada: true };

    const { pessoa: administrador } = await convidar(sistema.gateway, diretora, unidadeId, 'administrador');
    expect((await administrador.post('/api/titulares/identidade/pedidos', corpo)).status).toBe(403);

    const registrado = await diretora.post('/api/titulares/identidade/pedidos', corpo);
    expect(registrado.status).toBe(201);
    expect(registrado.json<PedidoDeTitular>()).toMatchObject({ tipo: 'eliminacao', situacao: 'em_andamento' });

    expect((await pessoa.get('/api/consultoras')).status).toBe(401);
    expect((await new Navegador(sistema.gateway).entrar(email)).status).not.toBe(200);
    const lista = (await diretora.get('/api/titulares/identidade/pedidos')).json<PedidoDeTitular[]>();
    expect(lista.map((p) => p.protocolo)).toEqual([registrado.json<PedidoDeTitular>().protocolo]);
  });

  it(
    'eliminação de ponta a ponta: depois da manutenção, não sobra nome, código MK, telefone nem e-mail em nenhum banco',
    { timeout: 180_000 },
    async () => {
      /** A resposta de uma criação: falha aqui, com o corpo, em vez de seguir com um ID indefinido. */
      const criado = <T>(resposta: Resposta): T => {
        expect(resposta.status, JSON.stringify(resposta.corpo)).toBeLessThan(300);
        return resposta.json<T>();
      };
      const inicio = new Date(Date.now() - 60_000);
      const { diretora, unidadeId } = await sistema.criarUnidade();
      // Marcas únicas: a varredura procura por elas em todas as tabelas, de todas as unidades.
      const marca = randomUUID().slice(0, 8);
      const nome = `Titular Eliminada ${marca}`;
      const codigoMk = `MK${marca.toUpperCase()}`;
      const telefone = `119${String(randomInt(10_000_000, 100_000_000))}`;
      const email = `titular.${marca}@exemplo.test`;

      // A mesma pessoa em todos os serviços: a conta de acesso, o cadastro de consultora, um potencial de antes e
      // a ficha de cliente, com o nome também nos textos livres dos registros dela.
      const { pessoa: conta, email: emailDaConta } = await convidar(sistema.gateway, diretora, unidadeId, 'consultora');
      const contaId = (await conta.get('/api/auth/get-session')).json<{ user: { id: string } }>().user.id;
      const consultora = criado<Consultora>(
        await diretora.post('/api/consultoras', {
          nome,
          codigoMk,
          telefone,
          email,
          observacoes: `Conversa com ${nome}`,
        }),
      );
      const potencial = await diretora.post('/api/potenciais', {
        nome,
        telefone,
        email,
        observacoes: `Indicada por ${nome}`,
        maioridadeConfirmada: true,
      });
      expect(potencial.status).toBe(201);
      const potencialId = potencial.json<{ id: string }>().id;
      const vinculo = { tipo: 'consultora', id: consultora.id };
      expect(
        (await diretora.post('/api/tarefas', { titulo: `Ligar para ${nome}`, descricao: telefone, vinculo })).status,
      ).toBe(201);
      expect(
        (
          await diretora.post('/api/agenda', {
            titulo: `Café com ${nome}`,
            tipo: 'entrevista_de_inicio',
            data: '2026-12-10',
            horaInicio: '14:00',
            vinculo,
          })
        ).status,
      ).toBe(201);
      const cliente = criado<Cliente>(
        await diretora.post('/api/clientes', { nome, telefone, email, maioridadeConfirmada: true }),
      );
      await diretora.put('/api/clientes/configuracao', { nomeDaConsultora: 'Consultora Exemplo' });
      expect(
        (
          await diretora.post(`/api/clientes/${cliente.id}/consentimentos`, {
            consente: true,
            data: hojeNoFuso(),
            canal: 'whatsapp',
          })
        ).status,
      ).toBe(201);
      const { id: produtoId } = criado<Produto>(
        await diretora.post('/api/produtos', {
          nome: 'Batom da Eliminação',
          precoEmCentavos: 4990,
          custoEmCentavos: 2500,
        }),
      );
      const venda = criado<Venda>(
        await diretora.post('/api/vendas', {
          clienteId: cliente.id,
          data: hojeNoFuso(),
          itens: [{ produtoId, quantidade: 1, precoUnitarioEmCentavos: 4990, custoUnitarioEmCentavos: 2500 }],
        }),
      );
      const [curso] = (await diretora.post('/api/cursos/oficiais')).json<InclusaoDosCursosOficiais>().incluidos as [
        Curso,
        ...Curso[],
      ];
      expect(
        (
          await diretora.put(`/api/cursos/${curso.id}/registros/${consultora.id}`, {
            status: 'concluido',
            observacoes: `Anotação de ${nome}`,
          })
        ).status,
      ).toBe(200);
      const { id: trilhaId } = (await diretora.post('/api/trilhas', { nome: 'Trilha da eliminação' })).json<Trilha>();
      await diretora.post(`/api/trilhas/${trilhaId}/etapas`, { tema: 'Dia 1' });
      expect(
        (
          await diretora.post('/api/trilhas/planos', {
            consultoraId: consultora.id,
            trilhaId,
            objetivo: `Meta de ${nome}`,
            observacoes: `Plano de ${nome}`,
          })
        ).status,
      ).toBe(201);

      const marcas = [nome, codigoMk, telefone, email, emailDaConta];
      // A varredura acha os dados antes: se não achasse, o "nada sobrou" do fim não provaria nada.
      expect(await tabelasComAsMarcas(marcas)).toEqual(
        expect.arrayContaining([
          'central_identidade: public.user',
          'central_equipe: public.consultora',
          'central_execucao: public.cliente',
          'central_desenvolvimento: public.plano_individual',
        ]),
      );

      const registrado = await diretora.post('/api/titulares/identidade/pedidos', {
        tipo: 'eliminacao',
        pessoa: { consultoraId: consultora.id, potencialId, clienteId: cliente.id, contaId },
        identidadeConfirmada: true,
      });
      expect(registrado.status).toBe(201);
      const { id: pedidoId, protocolo } = registrado.json<PedidoDeTitular>();

      // Os consumidores anotam a pendência; a manutenção de cada serviço elimina e conclui; a identidade marca o
      // andamento. A plataforma roda a manutenção a cada 15 minutos: aqui, até o pedido ficar pronto.
      let pedido: PedidoDeTitular | undefined;
      for (let rodada = 0; rodada < 30 && pedido?.situacao !== 'pronto'; rodada++) {
        for (const resumo of await rodarAsManutencoes()) expect(resumo.unidadesComFalha).toBe(0);
        await new Promise((resolver) => setTimeout(resolver, 500));
        const lista = (await diretora.get('/api/titulares/identidade/pedidos')).json<PedidoDeTitular[]>();
        pedido = lista.find((p) => p.id === pedidoId);
      }
      expect(pedido?.situacao).toBe('pronto');
      expect(pedido?.andamento.map((a) => [a.servico, a.concluidoEm !== null])).toEqual([
        ['identidade', true],
        ['equipe', true],
        ['execucao', true],
        ['desenvolvimento', true],
      ]);

      expect(await tabelasComAsMarcas(marcas)).toEqual([]);

      // O que fica, sem identificação: a consultora e a cliente anonimizadas, a venda; o potencial saiu.
      expect((await diretora.get(`/api/consultoras/${consultora.id}`)).json<Consultora>().nome).toBe(
        'Consultora anonimizada',
      );
      expect((await diretora.get(`/api/clientes/${cliente.id}`)).json<Cliente>().nome).toBe('Cliente anonimizada');
      expect((await diretora.get(`/api/potenciais/${potencialId}`)).status).toBe(404);
      expect((await diretora.get(`/api/vendas/${venda.id}`)).status).toBe(200);

      // A lista de pedidos atendidos tem o "aceito" e o "concluído", e o registro imutável não leva nenhuma marca.
      const registro = new RegistroImutavelS3({
        endereco: inject('registroEndereco'),
        bucket: BUCKET_DO_REGISTRO,
        regiao: 'us-east-1',
        credenciais: APLICACAO_NO_S3,
      });
      const fases: unknown[] = [];
      for (const colecao of ['pedidos-atendidos', 'exclusoes'] as const) {
        for await (const gravado of registro.listar(colecao, inicio)) {
          const texto = JSON.stringify(gravado.conteudo).toLowerCase();
          for (const marcaProcurada of marcas) expect(texto).not.toContain(marcaProcurada.toLowerCase());
          if (colecao === 'pedidos-atendidos' && gravado.conteudo['protocolo'] === protocolo) {
            fases.push(gravado.conteudo['fase']);
          }
        }
      }
      expect(fases.toSorted((a, b) => String(a).localeCompare(String(b)))).toEqual(['aceito', 'concluido']);
    },
  );
});

describe('app Expo pela porta da frente', () => {
  it('aceita a origem do app e recusa esquemas desconhecidos', async () => {
    const { email } = await sistema.criarUnidade();
    const app = await new Navegador(sistema.gateway).requisitar(
      'POST',
      '/api/auth/sign-in/email',
      { email, password: 'senha-de-teste-bem-longa' },
      { origin: '', 'sec-fetch-site': '', 'expo-origin': 'centraldiretorado://' },
    );
    expect(app.status).toBe(200);
    const pirata = await new Navegador(sistema.gateway).requisitar(
      'POST',
      '/api/auth/sign-in/email',
      { email, password: 'senha-de-teste-bem-longa' },
      { origin: 'app-pirata://', 'sec-fetch-site': '' },
    );
    expect(pirata.status).toBe(403);
  });
});
