/**
 * Reativação (tela 04): configuração da base, acompanhamentos, contatos, a confirmação PELO STATUS OFICIAL
 * (critério de aceite do PDF), encerramento, isolamento entre unidades, papéis e o evento de confirmação.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  dadosDeReativacaoConfirmadaSchema,
  envelopeDeEventoSchema,
  hojeNoFuso,
  type AcompanhamentoDeReativacao,
  type ConfiguracaoDaReativacao,
  type Consultora,
  type InteracaoDeReativacao,
  type ItemDaBaseDaReativacao,
  type Pagina,
  type ResumoDaReativacao,
} from '@central/contratos';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Cliente, novoContexto, ouvirEventos, subirEquipe } from './utilitarios.js';

let app: NestFastifyApplication;
let ouvinte: Awaited<ReturnType<typeof ouvirEventos>>;
/** Conexão direta com o papel da aplicação, para simular outra transação gravando ao mesmo tempo. */
let banco: pg.Pool;

beforeAll(async () => {
  app = await subirEquipe();
  banco = new pg.Pool({ connectionString: inject('bancoUrl'), max: 2 });
  ouvinte = await ouvirEventos('reativacao.*');
});

afterAll(async () => {
  await banco?.end();
  await ouvinte?.fechar();
  await app?.close();
});

/** Uma unidade nova por cenário: a configuração é da unidade, e um teste não interfere no outro. */
const novaDiretora = () => new Cliente(app, novoContexto('diretora'));

/** Repete a verificação até ela dar certo (a cada 20 ms, por até 5 s). */
async function esperarAte(condicao: () => Promise<boolean>, mensagem: string): Promise<void> {
  const limite = Date.now() + 5000;
  while (!(await condicao())) {
    if (Date.now() > limite) throw new Error(mensagem);
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
}

/** Data relativa a hoje (no fuso da unidade), em AAAA-MM-DD. */
function dia(deslocamento: number): string {
  const data = new Date(`${hojeNoFuso()}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + deslocamento);
  return data.toISOString().slice(0, 10);
}

async function criarConsultora(cliente: Cliente, dados: Record<string, unknown>): Promise<Consultora> {
  const resposta = await cliente.post('/api/consultoras', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Consultora>();
}

async function configurar(cliente: Cliente, statusElegiveis: string[], statusAtivos: string[]) {
  const resposta = await cliente.put('/api/reativacao/configuracao', { statusElegiveis, statusAtivos });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
  return resposta.json<ConfiguracaoDaReativacao>();
}

async function iniciar(cliente: Cliente, consultoraId: string, extras: Record<string, unknown> = {}) {
  const resposta = await cliente.post('/api/reativacao/acompanhamentos', { consultoraId, ...extras });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<AcompanhamentoDeReativacao>();
}

const acompanhamento = async (cliente: Cliente, id: string) =>
  (await cliente.get(`/api/reativacao/acompanhamentos/${id}`)).json<AcompanhamentoDeReativacao>();

/** Uma unidade configurada (P1 e P2 na base; A1 e A2 confirmam) com uma consultora P1 em acompanhamento. */
async function cenarioComAcompanhamento() {
  const diretora = novaDiretora();
  await configurar(diretora, ['P1', 'P2'], ['A1', 'A2']);
  const consultora = await criarConsultora(diretora, { nome: 'Consultora 01', statusOficial: 'P1' });
  const aberto = await iniciar(diretora, consultora.id, { proximaAcao: 'Abordagem pessoal' });
  return { diretora, consultora, aberto };
}

describe('configuração', () => {
  it('começa vazia: nada configurado, base vazia e indicadores zerados', async () => {
    const diretora = novaDiretora();
    await criarConsultora(diretora, { nome: 'Inativa sem regra', statusOficial: 'P1' });

    expect((await diretora.get('/api/reativacao/configuracao')).json()).toEqual({
      statusElegiveis: [],
      statusAtivos: [],
      configurada: false,
      atualizadoEm: null,
    });
    expect((await diretora.get('/api/reativacao/base')).json<Pagina<ItemDaBaseDaReativacao>>().total).toBe(0);
    expect((await diretora.get('/api/reativacao/resumo')).json<ResumoDaReativacao>()).toEqual({
      configurada: false,
      baseElegivel: 0,
      emContato: 0,
      retornosAtrasados: 0,
      reativadasNoMes: 0,
    });
  });

  it('salva normalizada, é da unidade e recusa o mesmo status nas duas listas', async () => {
    const diretora = novaDiretora();
    const salva = await configurar(diretora, ['p2', 'P1', 'P2'], ['a1']);
    expect(salva).toMatchObject({ statusElegiveis: ['P1', 'P2'], statusAtivos: ['A1'], configurada: true });
    expect(salva.atualizadoEm).not.toBeNull();

    const repetido = await diretora.put('/api/reativacao/configuracao', {
      statusElegiveis: ['A1'],
      statusAtivos: ['a1'],
    });
    expect(repetido.status).toBe(400);
    expect((await diretora.get('/api/reativacao/configuracao')).json()).toMatchObject({ statusAtivos: ['A1'] });

    // Outra unidade continua com a sua (vazia).
    const outra = novaDiretora();
    expect((await outra.get('/api/reativacao/configuracao')).json()).toMatchObject({ configurada: false });
  });
});

describe('base e acompanhamento', () => {
  it('a base traz só consultoras não arquivadas com status elegível, com filtro de status', async () => {
    const diretora = novaDiretora();
    await configurar(diretora, ['P1', 'P2'], ['A1']);
    const p1 = await criarConsultora(diretora, { nome: 'Janaína', codigoMk: 'MK0001', statusOficial: 'P1' });
    const p2 = await criarConsultora(diretora, { nome: 'Tayara', statusOficial: 'P2' });
    await criarConsultora(diretora, { nome: 'Ativa', statusOficial: 'A1' });
    await criarConsultora(diretora, { nome: 'A confirmar' });
    const arquivada = await criarConsultora(diretora, { nome: 'Arquivada', statusOficial: 'P1' });
    await diretora.post(`/api/consultoras/${arquivada.id}/arquivar`);

    const base = (await diretora.get('/api/reativacao/base')).json<Pagina<ItemDaBaseDaReativacao>>();
    expect(base.itens.map((item) => item.consultora.id).sort()).toEqual([p1.id, p2.id].sort());
    expect(base.itens.find((item) => item.consultora.id === p1.id)).toEqual({
      consultora: { id: p1.id, nome: 'Janaína', codigoMk: 'MK0001', statusOficial: 'P1' },
      ultimoContatoEm: null,
      acompanhamento: null,
    });

    const soP2 = (await diretora.get('/api/reativacao/base?status=p2')).json<Pagina<ItemDaBaseDaReativacao>>();
    expect(soP2.itens.map((item) => item.consultora.id)).toEqual([p2.id]);
    const porCodigo = (await diretora.get('/api/reativacao/base?busca=mk0001')).json<Pagina<ItemDaBaseDaReativacao>>();
    expect(porCodigo.itens.map((item) => item.consultora.id)).toEqual([p1.id]);
    expect((await diretora.get('/api/reativacao/resumo')).json<ResumoDaReativacao>().baseElegivel).toBe(2);
  });

  it('abre acompanhamento só para quem está na base, um de cada vez', async () => {
    const { diretora, consultora, aberto } = await cenarioComAcompanhamento();
    expect(aberto).toMatchObject({
      consultora: { id: consultora.id, statusOficial: 'P1', arquivada: false },
      etapa: 'contato',
      situacao: 'em_andamento',
      proximaAcao: 'Abordagem pessoal',
      reativadaEm: null,
    });

    const repetido = await diretora.post('/api/reativacao/acompanhamentos', { consultoraId: consultora.id });
    expect(repetido.status).toBe(409);
    expect(repetido.json()).toMatchObject({ codigo: 'ACOMPANHAMENTO_JA_ABERTO' });

    const ativa = await criarConsultora(diretora, { nome: 'Ativa', statusOficial: 'A1' });
    const foraDaBase = await diretora.post('/api/reativacao/acompanhamentos', { consultoraId: ativa.id });
    expect(foraDaBase.status).toBe(422);
    expect(foraDaBase.json()).toMatchObject({ codigo: 'CONSULTORA_FORA_DA_BASE' });

    const arquivada = await criarConsultora(diretora, { nome: 'Arquivada', statusOficial: 'P1' });
    await diretora.post(`/api/consultoras/${arquivada.id}/arquivar`);
    const deArquivada = await diretora.post('/api/reativacao/acompanhamentos', { consultoraId: arquivada.id });
    expect(deArquivada.json()).toMatchObject({ codigo: 'CONSULTORA_ARQUIVADA' });

    const deOutraUnidade = await criarConsultora(novaDiretora(), { nome: 'De outra unidade', statusOficial: 'P1' });
    const invalida = await diretora.post('/api/reativacao/acompanhamentos', { consultoraId: deOutraUnidade.id });
    expect(invalida.status).toBe(422);
    expect(invalida.json()).toMatchObject({ codigo: 'CONSULTORA_INVALIDA' });

    const situacaoNoCorpo = await diretora.post('/api/reativacao/acompanhamentos', {
      consultoraId: ativa.id,
      situacao: 'reativada',
    });
    expect(situacaoNoCorpo.status).toBe(400);

    const naBase = (await diretora.get('/api/reativacao/base?acompanhamento=em_andamento')).json<
      Pagina<ItemDaBaseDaReativacao>
    >();
    expect(naBase.itens.map((item) => item.acompanhamento?.id)).toEqual([aberto.id]);
  });

  it('abrir espera a gravação do status que está em andamento e decide pelo status novo', async () => {
    const diretora = novaDiretora();
    await configurar(diretora, ['P1'], ['A1']);
    const consultora = await criarConsultora(diretora, { nome: 'Consultora 04', statusOficial: 'P1' });

    // Outra transação (como a futura importação do Em Sintonia) grava o status ativo e ainda não terminou.
    const gravacao = await banco.connect();
    try {
      await gravacao.query('begin');
      await gravacao.query(`select set_config('app.unidade_id', $1, true)`, [diretora.contexto.unidadeId]);
      await gravacao.query(`update consultora set status_oficial = 'A1' where id = $1`, [consultora.id]);
      const { rows } = await gravacao.query<{ pid: number }>('select pg_backend_pid() as pid');
      const pidDaGravacao = rows[0]!.pid;

      const abertura = diretora.post('/api/reativacao/acompanhamentos', { consultoraId: consultora.id });
      // A abertura precisa ESPERAR a linha travada. Sem a trava, ela leria o status antigo (P1) e abriria o
      // acompanhamento para uma consultora que está ficando ativa.
      await esperarAte(async () => {
        const esperando = await banco.query<{ n: number }>(
          'select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))',
          [pidDaGravacao],
        );
        return (esperando.rows[0]?.n ?? 0) > 0;
      }, 'a abertura do acompanhamento não esperou a gravação do status');
      await gravacao.query('commit');

      const resposta = await abertura;
      expect(resposta.status).toBe(422);
      expect(resposta.json()).toMatchObject({ codigo: 'CONSULTORA_FORA_DA_BASE' });
    } finally {
      // Se algo falhou antes do commit, desfaz para não deixar a linha travada.
      await gravacao.query('rollback').catch(() => undefined);
      gravacao.release();
    }
  });

  it('registra contato com o autor do token e atualiza o plano; "pedido confirmado" não reativa', async () => {
    const { diretora, aberto } = await cenarioComAcompanhamento();
    const contato = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`, {
      canal: 'whatsapp',
      resultado: 'pedido_confirmado',
      resposta: 'Fez um pedido para voltar',
      etapa: 'orientacao_de_pedido',
      proximaAcao: 'Acompanhar a entrega',
      proximoContatoEm: dia(3),
    });
    expect(contato.status, JSON.stringify(contato.corpo)).toBe(201);
    expect(contato.json<InteracaoDeReativacao>()).toMatchObject({
      ocorridoEm: hojeNoFuso(),
      resultado: 'pedido_confirmado',
      etapaNova: 'orientacao_de_pedido',
      registradaPor: { id: diretora.contexto.usuarioId, nome: 'Diretora Teste' },
    });

    // Critério de aceite do PDF: conversa (mesmo com pedido) não confirma a reativação.
    expect(await acompanhamento(diretora, aberto.id)).toMatchObject({
      situacao: 'em_andamento',
      etapa: 'orientacao_de_pedido',
      proximaAcao: 'Acompanhar a entrega',
      proximoContatoEm: dia(3),
      ultimoContatoEm: hojeNoFuso(),
    });
    const historico = (await diretora.get(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`)).json<
      InteracaoDeReativacao[]
    >();
    expect(historico).toHaveLength(1);
  });

  it('recusa contato no futuro e autor no corpo', async () => {
    const { diretora, aberto } = await cenarioComAcompanhamento();
    const futuro = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`, {
      canal: 'telefone',
      ocorridoEm: dia(1),
    });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    const comAutor = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`, {
      canal: 'telefone',
      registradaPor: diretora.contexto.usuarioId,
    });
    expect(comAutor.status).toBe(400);
  });

  it('retorno atrasado aparece no filtro, no topo da base e no resumo', async () => {
    const { diretora, consultora, aberto } = await cenarioComAcompanhamento();
    await criarConsultora(diretora, { nome: 'Sem acompanhamento', statusOficial: 'P2' });
    const editado = await diretora.patch(`/api/reativacao/acompanhamentos/${aberto.id}`, { proximoContatoEm: dia(-2) });
    expect(editado.json<AcompanhamentoDeReativacao>().retornoAtrasado).toBe(true);

    const base = (await diretora.get('/api/reativacao/base')).json<Pagina<ItemDaBaseDaReativacao>>();
    expect(base.itens[0]?.consultora.id).toBe(consultora.id);
    const atrasados = (await diretora.get('/api/reativacao/base?atrasados=true')).json<
      Pagina<ItemDaBaseDaReativacao>
    >();
    expect(atrasados.itens.map((item) => item.consultora.id)).toEqual([consultora.id]);
    expect((await diretora.get('/api/reativacao/resumo')).json<ResumoDaReativacao>()).toMatchObject({
      configurada: true,
      baseElegivel: 2,
      emContato: 1,
      retornosAtrasados: 1,
    });
  });
});

describe('ordenação da base', () => {
  it('ordena pelo nome, status, último contato e próximo contato, com os vazios no fim', async () => {
    const diretora = novaDiretora();
    await configurar(diretora, ['P1', 'P2', 'P3'], ['A1']);
    await criarConsultora(diretora, { nome: 'Zélia', statusOficial: 'P1' });
    const bruna = await criarConsultora(diretora, { nome: 'Bruna', statusOficial: 'P3' });
    const marta = await criarConsultora(diretora, { nome: 'Marta', statusOficial: 'P2' });
    await criarConsultora(diretora, { nome: 'Ana', statusOficial: 'P2' });
    await iniciar(diretora, marta.id, { proximoContatoEm: dia(2) });
    const daBruna = await iniciar(diretora, bruna.id, { proximoContatoEm: dia(5) });
    const contato = await diretora.post(`/api/reativacao/acompanhamentos/${daBruna.id}/interacoes`, {
      canal: 'whatsapp',
      ocorridoEm: dia(-1),
    });
    expect(contato.status, JSON.stringify(contato.corpo)).toBe(201);
    const nomes = async (consulta: string) =>
      (await diretora.get(`/api/reativacao/base?${consulta}`))
        .json<Pagina<ItemDaBaseDaReativacao>>()
        .itens.map((item) => item.consultora.nome);

    // O empate segue a ordem de sempre: próximo contato mais cedo primeiro, sem acompanhamento no fim, depois o nome.
    expect(await nomes('ordenarPor=nome&sentido=decrescente')).toEqual(['Zélia', 'Marta', 'Bruna', 'Ana']);
    expect(await nomes('ordenarPor=statusOficial')).toEqual(['Zélia', 'Marta', 'Ana', 'Bruna']);
    expect(await nomes('ordenarPor=proximoContatoEm&sentido=decrescente')).toEqual(['Bruna', 'Marta', 'Ana', 'Zélia']);
    expect(await nomes('ordenarPor=ultimoContatoEm&sentido=decrescente')).toEqual(['Bruna', 'Marta', 'Ana', 'Zélia']);
    expect((await diretora.get('/api/reativacao/base?ordenarPor=codigoMk')).status).toBe(400);
  });
});

describe('confirmação pelo status oficial', () => {
  it('status ativo no cadastro confirma a reativação, encerra o plano e publica o evento', async () => {
    const { diretora, consultora, aberto } = await cenarioComAcompanhamento();
    const editada = await diretora.patch(`/api/consultoras/${consultora.id}`, { statusOficial: 'a1' });
    expect(editada.status, JSON.stringify(editada.corpo)).toBe(200);

    const confirmado = await acompanhamento(diretora, aberto.id);
    expect(confirmado).toMatchObject({
      situacao: 'reativada',
      statusConfirmado: 'A1',
      proximaAcao: null,
      proximoContatoEm: null,
    });
    expect(confirmado.reativadaEm).not.toBeNull();

    const recebido = await ouvinte.esperar(
      (envelope) =>
        envelope.tipo === 'reativacao.confirmada' &&
        (envelope.dados as { acompanhamentoId?: string }).acompanhamentoId === aberto.id,
    );
    const envelope = envelopeDeEventoSchema.parse(recebido.envelope);
    expect(envelope).toMatchObject({ origem: 'equipe', unidadeId: diretora.contexto.unidadeId, versao: 1 });
    expect(dadosDeReativacaoConfirmadaSchema.parse(envelope.dados)).toEqual({
      acompanhamentoId: aberto.id,
      consultoraId: consultora.id,
      statusOficial: 'A1',
      reativadaEm: confirmado.reativadaEm,
    });

    expect((await diretora.get('/api/reativacao/resumo')).json<ResumoDaReativacao>()).toMatchObject({
      reativadasNoMes: 1,
      emContato: 0,
      baseElegivel: 0,
    });
    const doMes = (await diretora.get('/api/reativacao/acompanhamentos?reativadasNoMes=true')).json<
      Pagina<AcompanhamentoDeReativacao>
    >();
    expect(doMes.itens.map((item) => item.id)).toEqual([aberto.id]);
  });

  it('status que não é ativo (ou edição sem status) não confirma', async () => {
    const { diretora, consultora, aberto } = await cenarioComAcompanhamento();
    await diretora.patch(`/api/consultoras/${consultora.id}`, { statusOficial: 'P2' });
    await diretora.patch(`/api/consultoras/${consultora.id}`, { observacoes: 'Sem mudança de status' });
    expect((await acompanhamento(diretora, aberto.id)).situacao).toBe('em_andamento');
  });

  it('reativado é histórico: não muda nem recebe contato; uma nova tentativa abre outro', async () => {
    const { diretora, consultora, aberto } = await cenarioComAcompanhamento();
    await diretora.patch(`/api/consultoras/${consultora.id}`, { statusOficial: 'A2' });

    const editar = await diretora.patch(`/api/reativacao/acompanhamentos/${aberto.id}`, { etapa: 'treinamento' });
    expect(editar.status).toBe(409);
    expect(editar.json()).toMatchObject({ codigo: 'ACOMPANHAMENTO_FINALIZADO' });
    const contato = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`, {
      canal: 'telefone',
    });
    expect(contato.status).toBe(409);
    const encerrar = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/encerramento`, {
      motivo: 'Tentativa de reescrever o histórico',
    });
    expect(encerrar.status).toBe(409);

    // Meses depois, ficou inativa de novo: novo acompanhamento, e o anterior continua no histórico dela.
    await diretora.patch(`/api/consultoras/${consultora.id}`, { statusOficial: 'P1' });
    const novo = await iniciar(diretora, consultora.id);
    const historico = (
      await diretora.get(`/api/reativacao/acompanhamentos?situacao=todas&consultoraId=${consultora.id}`)
    ).json<Pagina<AcompanhamentoDeReativacao>>();
    expect(historico.itens.map((item) => item.id).sort()).toEqual([aberto.id, novo.id].sort());
  });

  it('salvar a configuração confirma quem já estava com um status que passou a ser ativo', async () => {
    const diretora = novaDiretora();
    await configurar(diretora, ['P1'], ['A1']);
    const consultora = await criarConsultora(diretora, { nome: 'Priscila', statusOficial: 'P1' });
    const aberto = await iniciar(diretora, consultora.id);
    // "A3" ainda não conta como ativo: nada acontece.
    await diretora.patch(`/api/consultoras/${consultora.id}`, { statusOficial: 'A3' });
    expect((await acompanhamento(diretora, aberto.id)).situacao).toBe('em_andamento');

    await configurar(diretora, ['P1'], ['A1', 'A3']);
    expect(await acompanhamento(diretora, aberto.id)).toMatchObject({ situacao: 'reativada', statusConfirmado: 'A3' });
    await ouvinte.esperar(
      (envelope) =>
        envelope.tipo === 'reativacao.confirmada' &&
        (envelope.dados as { acompanhamentoId?: string }).acompanhamentoId === aberto.id,
    );
  });
});

describe('encerramento', () => {
  it('encerra com motivo, vira histórico e libera um novo acompanhamento', async () => {
    const { diretora, consultora, aberto } = await cenarioComAcompanhamento();
    const semMotivo = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/encerramento`, { motivo: ' ' });
    expect(semMotivo.status).toBe(400);

    const encerrado = await diretora.post(`/api/reativacao/acompanhamentos/${aberto.id}/encerramento`, {
      motivo: 'Sem interesse em voltar agora',
    });
    expect(encerrado.status, JSON.stringify(encerrado.corpo)).toBe(200);
    expect(encerrado.json<AcompanhamentoDeReativacao>()).toMatchObject({
      situacao: 'encerrada',
      motivoDoEncerramento: 'Sem interesse em voltar agora',
      proximaAcao: null,
    });
    expect((await diretora.patch(`/api/reativacao/acompanhamentos/${aberto.id}`, { etapa: 'retorno' })).status).toBe(
      409,
    );
    expect((await iniciar(diretora, consultora.id)).situacao).toBe('em_andamento');
  });
});

describe('isolamento entre unidades e papéis', () => {
  it('outra unidade não vê nem altera o acompanhamento (404, como se não existisse)', async () => {
    const { aberto } = await cenarioComAcompanhamento();
    const outra = novaDiretora();
    expect((await outra.get(`/api/reativacao/acompanhamentos/${aberto.id}`)).status).toBe(404);
    expect((await outra.patch(`/api/reativacao/acompanhamentos/${aberto.id}`, { etapa: 'retorno' })).status).toBe(404);
    expect((await outra.get(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`)).status).toBe(404);
    expect(
      (await outra.post(`/api/reativacao/acompanhamentos/${aberto.id}/interacoes`, { canal: 'telefone' })).status,
    ).toBe(404);
    expect(
      (await outra.post(`/api/reativacao/acompanhamentos/${aberto.id}/encerramento`, { motivo: 'Intrusa' })).status,
    ).toBe(404);
    const lista = (await outra.get('/api/reativacao/acompanhamentos?situacao=todas')).json<
      Pagina<AcompanhamentoDeReativacao>
    >();
    expect(lista.total).toBe(0);
  });

  it('consultora (papel) não usa a reativação; ninguém sem token entra', async () => {
    const { diretora, aberto } = await cenarioComAcompanhamento();
    const consultora = new Cliente(app, novoContexto('consultora', diretora.contexto.unidadeId));
    expect((await consultora.get('/api/reativacao/base')).status).toBe(403);
    expect((await consultora.get(`/api/reativacao/acompanhamentos/${aberto.id}`)).status).toBe(403);
    expect(
      (await consultora.put('/api/reativacao/configuracao', { statusElegiveis: [], statusAtivos: [] })).status,
    ).toBe(403);

    expect((await app.inject({ method: 'GET', url: '/api/reativacao/resumo' })).statusCode).toBe(401);
  });

  it('valida o ID antes de consultar o banco', async () => {
    const diretora = novaDiretora();
    expect((await diretora.get('/api/reativacao/acompanhamentos/nao-e-uuid')).status).toBe(400);
  });
});
