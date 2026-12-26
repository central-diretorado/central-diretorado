/**
 * Passo a passo (tela 06): roteiros com etapas, aplicação que cria uma tarefa por etapa com a responsável e o prazo,
 * andamento pelas tarefas, cancelamento, uma aplicação ativa por roteiro e pessoa, histórico de quem marcou,
 * isolamento entre unidades, papéis e alterações simultâneas.
 */
import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type AplicacaoDeRoteiro,
  hojeNoFuso,
  type Pagina,
  type ResumoDaAplicacao,
  type Roteiro,
  somarDias,
  type Tarefa,
} from '@central/contratos';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Cliente, novoContexto, subirExecucao } from './utilitarios.js';

let app: NestFastifyApplication;
let migrador: pg.Pool;

beforeAll(async () => {
  app = await subirExecucao();
  migrador = new pg.Pool({ connectionString: inject('bancoUrlMigracao'), max: 1 });
});

afterAll(async () => {
  await migrador?.end();
  await app?.close();
});

const novaUnidade = (papel = 'diretora') => new Cliente(app, novoContexto(papel));

/** Cria um roteiro com as etapas pedidas e devolve o roteiro como ficou. */
async function criarRoteiro(
  cliente: Cliente,
  etapas: { titulo: string; quemFaz: string; prazoEmDias: number }[],
  nome = `Roteiro ${randomUUID().slice(0, 8)}`,
): Promise<Roteiro> {
  const criado = await cliente.post('/api/roteiros', { nome });
  expect(criado.status, JSON.stringify(criado.corpo)).toBe(201);
  let roteiro = criado.json<Roteiro>();
  for (const etapa of etapas) {
    const resposta = await cliente.post(`/api/roteiros/${roteiro.id}/etapas`, etapa);
    expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
    roteiro = resposta.json<Roteiro>();
  }
  return roteiro;
}

async function aplicar(cliente: Cliente, roteiroId: string, corpo: Record<string, unknown>) {
  const resposta = await cliente.post(`/api/roteiros/${roteiroId}/aplicacoes`, corpo);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<AplicacaoDeRoteiro>();
}

const daConsultora = (id: string = randomUUID()) => ({ tipo: 'consultora', id });

/** As etapas da "Nova consultora" do relatório de 19/12 (dados de exemplo). */
const NOVA_CONSULTORA = [
  { titulo: 'Boas-vindas e acesso à Central', quemFaz: 'diretora', prazoEmDias: 0 },
  { titulo: 'Montar lista de 30 nomes', quemFaz: 'consultora', prazoEmDias: 2 },
  { titulo: 'Fechar primeiro pedido', quemFaz: 'as_duas', prazoEmDias: 7 },
];

/** O histórico de alterações de um registro, lido como o dono do banco (sujeito ao RLS da unidade). */
async function historico(unidadeId: string, registroId: string) {
  const cliente = await migrador.connect();
  try {
    await cliente.query('begin');
    await cliente.query(`select set_config('app.unidade_id', $1, true)`, [unidadeId]);
    const { rows } = await cliente.query<{ operacao: string; usuario_id: string | null; estado: string | null }>(
      `select operacao, usuario_id, dados_novos->>'estado' as estado
         from registro_auditoria where registro_id = $1 order by ocorrido_em, id`,
      [registroId],
    );
    await cliente.query('commit');
    return rows;
  } finally {
    cliente.release();
  }
}

describe('roteiros', () => {
  it('começa vazio; inclui, altera, move e remove etapas pelo ID', async () => {
    const unidade = novaUnidade();
    expect((await unidade.get('/api/roteiros')).json()).toEqual([]);
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA, '  Nova consultora — primeiros 7 dias ');
    expect(roteiro).toMatchObject({ nome: 'Nova consultora — primeiros 7 dias', descricao: null, aplicacoesAtivas: 0 });
    expect(roteiro.etapas.map((etapa) => etapa.titulo)).toEqual(NOVA_CONSULTORA.map((etapa) => etapa.titulo));
    const [primeira, segunda, terceira] = roteiro.etapas.map((etapa) => etapa.id) as [string, string, string];

    const alterada = await unidade.put(`/api/roteiros/${roteiro.id}/etapas/${segunda}`, {
      titulo: 'Montar lista de 50 nomes',
      quemFaz: 'as_duas',
      prazoEmDias: 3,
    });
    expect(alterada.json<Roteiro>().etapas[1]).toEqual({
      id: segunda,
      titulo: 'Montar lista de 50 nomes',
      quemFaz: 'as_duas',
      prazoEmDias: 3,
    });
    const movida = await unidade.post(`/api/roteiros/${roteiro.id}/etapas/${terceira}/mover`, { posicao: 1 });
    expect(movida.json<Roteiro>().etapas.map((etapa) => etapa.id)).toEqual([terceira, primeira, segunda]);
    const removida = await unidade.post(`/api/roteiros/${roteiro.id}/etapas/${primeira}/remover`);
    expect(removida.json<Roteiro>().etapas.map((etapa) => etapa.id)).toEqual([terceira, segunda]);
    expect((await unidade.post(`/api/roteiros/${roteiro.id}/etapas/${primeira}/remover`)).status).toBe(404);

    expect((await unidade.get('/api/roteiros')).json<Roteiro[]>().map((item) => item.id)).toEqual([roteiro.id]);
  });

  it('nome único na unidade (sem diferença de maiúsculas) e no máximo 30 etapas', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [], 'Fechamento do mês');
    const repetido = await unidade.post('/api/roteiros', { nome: 'FECHAMENTO DO MÊS' });
    expect(repetido.status).toBe(409);
    expect(repetido.json()).toMatchObject({ codigo: 'ROTEIRO_DUPLICADO' });
    // Em outra unidade, o mesmo nome pode.
    expect((await novaUnidade().post('/api/roteiros', { nome: 'Fechamento do mês' })).status).toBe(201);

    for (let dia = 0; dia < 30; dia++) {
      const incluida = await unidade.post(`/api/roteiros/${roteiro.id}/etapas`, {
        titulo: `Etapa ${dia}`,
        quemFaz: 'diretora',
        prazoEmDias: dia,
      });
      expect(incluida.status).toBe(200);
    }
    const demais = await unidade.post(`/api/roteiros/${roteiro.id}/etapas`, {
      titulo: 'Etapa a mais',
      quemFaz: 'diretora',
      prazoEmDias: 0,
    });
    expect(demais.status).toBe(409);
    expect(demais.json()).toMatchObject({ codigo: 'LIMITE_DE_ETAPAS' });
  });

  it('arquivado é somente leitura e não é aplicado; desarquivar devolve', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    expect((await unidade.post(`/api/roteiros/${roteiro.id}/arquivar`)).json<Roteiro>().arquivadoEm).not.toBeNull();
    expect((await unidade.get('/api/roteiros')).json()).toEqual([]);
    expect((await unidade.get('/api/roteiros?situacao=arquivados')).json<Roteiro[]>()).toHaveLength(1);
    for (const resposta of [
      await unidade.patch(`/api/roteiros/${roteiro.id}`, { nome: 'Outro nome' }),
      await unidade.post(`/api/roteiros/${roteiro.id}/etapas`, NOVA_CONSULTORA[0]),
      await unidade.post(`/api/roteiros/${roteiro.id}/aplicacoes`, { vinculo: null }),
    ]) {
      expect(resposta.status).toBe(409);
      expect(resposta.json()).toMatchObject({ codigo: 'ROTEIRO_ARQUIVADO' });
    }
    expect((await unidade.post(`/api/roteiros/${roteiro.id}/desarquivar`)).json<Roteiro>().arquivadoEm).toBeNull();
    expect((await unidade.post(`/api/roteiros/${roteiro.id}/aplicacoes`, { vinculo: null })).status).toBe(201);
  });
});

describe('aplicar', () => {
  it('cria uma tarefa por etapa, na ordem, com o prazo em dias corridos e a responsável que a etapa diz', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const consultora = daConsultora();
    const inicio = '2026-12-28';

    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: consultora, inicio });

    expect(aplicacao).toMatchObject({
      roteiroId: roteiro.id,
      nomeDoRoteiro: roteiro.nome,
      vinculo: consultora,
      inicio,
      estado: 'ativa',
      concluidaEm: null,
      canceladaEm: null,
      motivoDoCancelamento: null,
      progresso: { total: 3, concluidas: 0, vencidas: 0 },
    });
    const quemAplicou = unidade.contexto.usuarioId;
    expect(
      aplicacao.etapas.map((etapa) => ({
        titulo: etapa.titulo,
        prazo: etapa.prazo,
        responsavelId: etapa.responsavelId,
        responsavelConsultoraId: etapa.responsavelConsultoraId,
        acompanhanteId: etapa.acompanhanteId,
      })),
    ).toEqual([
      {
        titulo: 'Boas-vindas e acesso à Central',
        prazo: '2026-12-28',
        responsavelId: quemAplicou,
        responsavelConsultoraId: null,
        acompanhanteId: null,
      },
      // Dia 2 e dia 7 em dias corridos: a virada do ano não muda a conta.
      {
        titulo: 'Montar lista de 30 nomes',
        prazo: '2026-12-30',
        responsavelId: null,
        responsavelConsultoraId: consultora.id,
        acompanhanteId: null,
      },
      {
        titulo: 'Fechar primeiro pedido',
        prazo: '2027-01-04',
        responsavelId: null,
        responsavelConsultoraId: consultora.id,
        acompanhanteId: quemAplicou,
      },
    ]);
    for (const etapa of aplicacao.etapas) {
      expect(etapa).toMatchObject({ estado: 'pendente', vinculo: consultora, aplicacaoDeRoteiroId: aplicacao.id });
    }
    // As etapas são tarefas: aparecem na lista de tarefas da consultora.
    const daPessoa = await unidade.get(`/api/tarefas?vinculoTipo=consultora&vinculoId=${consultora.id}`);
    expect(daPessoa.json<Pagina<Tarefa>>().total).toBe(3);
    expect((await unidade.get(`/api/roteiros/${roteiro.id}`)).json<Roteiro>().aplicacoesAtivas).toBe(1);
  });

  it('sem início, começa hoje no fuso da unidade; "hoje" é o dia do início', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: null });
    expect(aplicacao.inicio).toBe(hojeNoFuso());
    expect(aplicacao.vinculo).toBeNull();
    expect(aplicacao.etapas[0]).toMatchObject({ prazo: hojeNoFuso(), vinculo: null });
  });

  it('etapa da consultora (ou das duas) só num roteiro aplicado a uma consultora', async () => {
    const unidade = novaUnidade();
    const comConsultora = await criarRoteiro(unidade, NOVA_CONSULTORA);
    for (const vinculo of [null, { tipo: 'potencial', id: randomUUID() }]) {
      const recusada = await unidade.post(`/api/roteiros/${comConsultora.id}/aplicacoes`, { vinculo });
      expect(recusada.status).toBe(422);
      expect(recusada.json()).toMatchObject({ codigo: 'ROTEIRO_EXIGE_CONSULTORA' });
    }
    // Só com etapas da diretora: vale para potencial e para a unidade.
    const daDiretora = await criarRoteiro(unidade, [
      { titulo: 'Retomar conversa', quemFaz: 'diretora', prazoEmDias: 1 },
    ]);
    expect((await aplicar(unidade, daDiretora.id, { vinculo: { tipo: 'potencial', id: randomUUID() } })).estado).toBe(
      'ativa',
    );
    expect((await unidade.get('/api/tarefas?estado=todas')).json<Pagina<Tarefa>>().total).toBe(1);
  });

  it('roteiro sem etapas: 422; inexistente ou de outra unidade: 404', async () => {
    const unidade = novaUnidade();
    const vazio = await criarRoteiro(unidade, []);
    const semEtapas = await unidade.post(`/api/roteiros/${vazio.id}/aplicacoes`, { vinculo: null });
    expect(semEtapas.status).toBe(422);
    expect(semEtapas.json()).toMatchObject({ codigo: 'ROTEIRO_SEM_ETAPAS' });
    const deOutra = await criarRoteiro(novaUnidade(), [NOVA_CONSULTORA[0]!]);
    for (const id of [deOutra.id, randomUUID()]) {
      const resposta = await unidade.post(`/api/roteiros/${id}/aplicacoes`, { vinculo: null });
      expect(resposta.status).toBe(404);
      expect(resposta.json()).toMatchObject({ codigo: 'ROTEIRO_NAO_ENCONTRADO' });
    }
  });

  it('uma aplicação ativa por roteiro e por pessoa (a unidade conta como uma pessoa)', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    const consultora = daConsultora();
    await aplicar(unidade, roteiro.id, { vinculo: consultora });
    await aplicar(unidade, roteiro.id, { vinculo: null });
    for (const vinculo of [consultora, null]) {
      const repetida = await unidade.post(`/api/roteiros/${roteiro.id}/aplicacoes`, { vinculo });
      expect(repetida.status).toBe(409);
      expect(repetida.json()).toMatchObject({ codigo: 'APLICACAO_EM_ANDAMENTO' });
    }
    // Outra pessoa e outro roteiro, para a mesma pessoa, podem.
    await aplicar(unidade, roteiro.id, { vinculo: daConsultora() });
    const outro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    await aplicar(unidade, outro.id, { vinculo: consultora });
  });

  it('duas aplicações iguais ao mesmo tempo: uma entra e a outra recebe 409', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const consultora = daConsultora();
    const respostas = await Promise.all(
      [1, 2].map(() => unidade.post(`/api/roteiros/${roteiro.id}/aplicacoes`, { vinculo: consultora })),
    );
    expect(respostas.map((resposta) => resposta.status).sort((a, b) => a - b)).toEqual([201, 409]);
    // Nenhuma tarefa sobra da aplicação recusada.
    expect((await unidade.get('/api/tarefas?estado=todas')).json<Pagina<Tarefa>>().total).toBe(3);
  });

  it('mudar o roteiro depois não muda o que já foi aplicado', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: daConsultora() });
    await unidade.post(`/api/roteiros/${roteiro.id}/etapas/${roteiro.etapas[0]!.id}/remover`);
    await unidade.patch(`/api/roteiros/${roteiro.id}`, { nome: 'Nome novo' });
    const depois = (await unidade.get(`/api/roteiros/aplicacoes/${aplicacao.id}`)).json<AplicacaoDeRoteiro>();
    expect(depois.etapas.map((etapa) => etapa.titulo)).toEqual(NOVA_CONSULTORA.map((etapa) => etapa.titulo));
    expect(depois.nomeDoRoteiro).toBe('Nome novo');
  });
});

describe('andamento pelas tarefas', () => {
  it('marcar as etapas avança o progresso; a última conclui; reabrir volta a ativo', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: daConsultora() });
    const [primeira, segunda, terceira] = aplicacao.etapas as [Tarefa, Tarefa, Tarefa];
    const ler = async () => (await unidade.get(`/api/roteiros/aplicacoes/${aplicacao.id}`)).json<AplicacaoDeRoteiro>();

    expect((await unidade.post(`/api/tarefas/${primeira.id}/conclusao`, {})).status).toBe(200);
    expect((await ler()).progresso).toEqual({ total: 3, concluidas: 1, vencidas: 0 });
    await unidade.post(`/api/tarefas/${segunda.id}/conclusao`, {});
    await unidade.post(`/api/tarefas/${terceira.id}/conclusao`, { resultado: 'Pedido feito' });
    const concluida = await ler();
    expect(concluida).toMatchObject({ estado: 'concluida', progresso: { total: 3, concluidas: 3, vencidas: 0 } });
    expect(concluida.concluidaEm).not.toBeNull();
    expect((await unidade.get(`/api/roteiros/${roteiro.id}`)).json<Roteiro>().aplicacoesAtivas).toBe(0);

    expect((await unidade.post(`/api/tarefas/${segunda.id}/reabertura`)).status).toBe(200);
    expect(await ler()).toMatchObject({ estado: 'ativa', concluidaEm: null, progresso: { concluidas: 2 } });
  });

  it('a diretora marca a etapa da consultora, e o histórico registra quem marcou', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[1]!]);
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: daConsultora() });
    const etapa = aplicacao.etapas[0]!;
    expect(etapa.responsavelId).toBeNull();
    await unidade.post(`/api/tarefas/${etapa.id}/conclusao`, {});
    const alteracoes = await historico(unidade.contexto.unidadeId, etapa.id);
    expect(alteracoes.at(-1)).toEqual({
      operacao: 'UPDATE',
      usuario_id: unidade.contexto.usuarioId,
      estado: 'concluida',
    });
    const daAplicacao = await historico(unidade.contexto.unidadeId, aplicacao.id);
    expect(daAplicacao.map((alteracao) => [alteracao.operacao, alteracao.estado])).toEqual([
      ['INSERT', 'ativa'],
      ['UPDATE', 'concluida'],
    ]);
  });

  it('a etapa não é cancelada sozinha nem muda de pessoa, mas o resto dela se edita', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const consultora = daConsultora();
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: consultora });
    const etapa = aplicacao.etapas[1]!;

    for (const corpo of [{ estado: 'cancelada' }, { vinculo: daConsultora() }, { vinculo: null }]) {
      const recusada = await unidade.patch(`/api/tarefas/${etapa.id}`, corpo);
      expect(recusada.status, JSON.stringify(corpo)).toBe(409);
      expect(recusada.json()).toMatchObject({ codigo: 'ETAPA_DO_ROTEIRO' });
    }
    const editada = await unidade.patch(`/api/tarefas/${etapa.id}`, {
      titulo: 'Montar lista de 40 nomes',
      prazo: somarDias(aplicacao.inicio, 3),
      estado: 'em_andamento',
      vinculo: consultora,
    });
    expect(editada.status, JSON.stringify(editada.corpo)).toBe(200);
    expect(editada.json<Tarefa>()).toMatchObject({ titulo: 'Montar lista de 40 nomes', estado: 'em_andamento' });
  });

  it('reabrir a etapa de um passo a passo concluído, com outro igual em andamento: 409', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    const consultora = daConsultora();
    const primeira = await aplicar(unidade, roteiro.id, { vinculo: consultora });
    await unidade.post(`/api/tarefas/${primeira.etapas[0]!.id}/conclusao`, {});
    // Concluído o primeiro, o mesmo roteiro pode ser aplicado de novo à mesma pessoa.
    await aplicar(unidade, roteiro.id, { vinculo: consultora });
    const reabrir = await unidade.post(`/api/tarefas/${primeira.etapas[0]!.id}/reabertura`);
    expect(reabrir.status).toBe(409);
    expect(reabrir.json()).toMatchObject({ codigo: 'APLICACAO_EM_ANDAMENTO' });
    // Nada mudou: a etapa continua concluída.
    expect((await unidade.get(`/api/tarefas/${primeira.etapas[0]!.id}`)).json<Tarefa>().estado).toBe('concluida');
  });

  it('etapas vencidas contam no progresso (início no passado)', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const aplicacao = await aplicar(unidade, roteiro.id, {
      vinculo: daConsultora(),
      inicio: somarDias(hojeNoFuso(), -3),
    });
    // Dia 0 e dia 2 já passaram; o dia 7 ainda não.
    expect(aplicacao.progresso).toEqual({ total: 3, concluidas: 0, vencidas: 2 });
  });
});

describe('cancelar', () => {
  it('cancela as etapas em aberto, guarda o motivo e mantém as concluídas', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const consultora = daConsultora();
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: consultora });
    await unidade.post(`/api/tarefas/${aplicacao.etapas[0]!.id}/conclusao`, {});

    const cancelada = await unidade.post(`/api/roteiros/aplicacoes/${aplicacao.id}/cancelar`, {
      motivo: 'nao_se_aplica_mais',
    });
    expect(cancelada.status, JSON.stringify(cancelada.corpo)).toBe(200);
    const corpo = cancelada.json<AplicacaoDeRoteiro>();
    expect(corpo).toMatchObject({ estado: 'cancelada', motivoDoCancelamento: 'nao_se_aplica_mais' });
    expect(corpo.canceladaEm).not.toBeNull();
    expect(corpo.etapas.map((etapa) => etapa.estado)).toEqual(['concluida', 'cancelada', 'cancelada']);

    const deNovo = await unidade.post(`/api/roteiros/aplicacoes/${aplicacao.id}/cancelar`, {
      motivo: 'aplicado_por_engano',
    });
    expect(deNovo.status).toBe(409);
    expect(deNovo.json()).toMatchObject({ codigo: 'APLICACAO_ENCERRADA' });
    // As etapas de um passo a passo cancelado não reabrem.
    for (const etapa of corpo.etapas) {
      const reabrir = await unidade.post(`/api/tarefas/${etapa.id}/reabertura`);
      expect(reabrir.status).toBe(409);
      expect(reabrir.json()).toMatchObject({ codigo: 'APLICACAO_CANCELADA' });
    }
    // Cancelado, o roteiro pode ser aplicado de novo à mesma pessoa.
    await aplicar(unidade, roteiro.id, { vinculo: consultora });
  });

  it('cancelar e marcar a etapa ao mesmo tempo terminam sem impasse', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, NOVA_CONSULTORA);
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: daConsultora() });
    const [cancelar, concluir] = await Promise.all([
      unidade.post(`/api/roteiros/aplicacoes/${aplicacao.id}/cancelar`, { motivo: 'aplicado_por_engano' }),
      unidade.post(`/api/tarefas/${aplicacao.etapas[0]!.id}/conclusao`, {}),
    ]);
    expect(cancelar.status).toBe(200);
    // Se o cancelamento veio antes, a etapa já está cancelada: 409; se veio depois, ela fica concluída.
    expect([200, 409]).toContain(concluir.status);
    const final = (await unidade.get(`/api/roteiros/aplicacoes/${aplicacao.id}`)).json<AplicacaoDeRoteiro>();
    expect(final.estado).toBe('cancelada');
    expect(final.etapas[0]!.estado).toBe(concluir.status === 200 ? 'concluida' : 'cancelada');
  });
});

describe('lista de aplicações', () => {
  it('mostra as ativas e filtra por estado, roteiro, pessoa e unidade', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    const outro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    const consultora = daConsultora();
    const daPessoa = await aplicar(unidade, roteiro.id, { vinculo: consultora });
    const daUnidade = await aplicar(unidade, roteiro.id, { vinculo: null });
    const doOutro = await aplicar(unidade, outro.id, { vinculo: consultora });
    await unidade.post(`/api/roteiros/aplicacoes/${doOutro.id}/cancelar`, { motivo: 'trocado_por_outro_roteiro' });

    const ids = async (consulta: string) =>
      (await unidade.get(`/api/roteiros/aplicacoes${consulta}`)).json<ResumoDaAplicacao[]>().map((item) => item.id);
    expect((await ids('')).sort()).toEqual([daPessoa.id, daUnidade.id].sort());
    expect(await ids('?estado=cancelada')).toEqual([doOutro.id]);
    expect((await ids('?estado=todas')).sort()).toEqual([daPessoa.id, daUnidade.id, doOutro.id].sort());
    expect(await ids(`?roteiroId=${outro.id}&estado=todas`)).toEqual([doOutro.id]);
    expect((await ids(`?vinculoTipo=consultora&vinculoId=${consultora.id}&estado=todas`)).sort()).toEqual(
      [daPessoa.id, doOutro.id].sort(),
    );
    expect(await ids('?vinculoTipo=unidade')).toEqual([daUnidade.id]);
    expect((await unidade.get('/api/roteiros/aplicacoes?vinculoTipo=consultora')).status).toBe(400);
  });
});

describe('isolamento e papéis', () => {
  it('outra unidade não vê nem mexe no roteiro, na aplicação ou nas etapas: 404', async () => {
    const dona = novaUnidade();
    const roteiro = await criarRoteiro(dona, NOVA_CONSULTORA);
    const aplicacao = await aplicar(dona, roteiro.id, { vinculo: daConsultora() });
    const intrusa = novaUnidade();
    expect((await intrusa.get(`/api/roteiros/${roteiro.id}`)).status).toBe(404);
    expect((await intrusa.patch(`/api/roteiros/${roteiro.id}`, { nome: 'Invadido' })).status).toBe(404);
    expect((await intrusa.get(`/api/roteiros/aplicacoes/${aplicacao.id}`)).status).toBe(404);
    expect(
      (await intrusa.post(`/api/roteiros/aplicacoes/${aplicacao.id}/cancelar`, { motivo: 'aplicado_por_engano' }))
        .status,
    ).toBe(404);
    expect((await intrusa.post(`/api/tarefas/${aplicacao.etapas[0]!.id}/conclusao`, {})).status).toBe(404);
    expect((await intrusa.get('/api/roteiros/aplicacoes?estado=todas')).json()).toEqual([]);
  });

  it('a administradora usa o passo a passo; a consultora recebe 403', async () => {
    const unidadeId = randomUUID();
    const administradora = new Cliente(app, novoContexto('administrador', unidadeId));
    const roteiro = await criarRoteiro(administradora, [NOVA_CONSULTORA[0]!]);
    await aplicar(administradora, roteiro.id, { vinculo: null });
    const consultora = new Cliente(app, novoContexto('consultora', unidadeId));
    for (const resposta of [
      await consultora.get('/api/roteiros'),
      await consultora.post('/api/roteiros', { nome: 'Meu roteiro' }),
      await consultora.post(`/api/roteiros/${roteiro.id}/aplicacoes`, { vinculo: null }),
      await consultora.get('/api/roteiros/aplicacoes'),
    ]) {
      expect(resposta.status).toBe(403);
    }
  });

  it('sem token: 401', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/roteiros' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/roteiros/aplicacoes' })).statusCode).toBe(401);
  });
});

describe('validação', () => {
  it('recusa corpo inválido e campos que não existem', async () => {
    const unidade = novaUnidade();
    const roteiro = await criarRoteiro(unidade, [NOVA_CONSULTORA[0]!]);
    for (const [url, corpo] of [
      ['/api/roteiros', { nome: 'X' }],
      ['/api/roteiros', { nome: 'Roteiro', unidadeId: randomUUID() }],
      [`/api/roteiros/${roteiro.id}/etapas`, { titulo: 'Etapa', quemFaz: 'diretora', prazoEmDias: -1 }],
      [`/api/roteiros/${roteiro.id}/etapas`, { titulo: 'Etapa', quemFaz: 'iniciadora', prazoEmDias: 1 }],
      [`/api/roteiros/${roteiro.id}/aplicacoes`, {}],
      [`/api/roteiros/${roteiro.id}/aplicacoes`, { vinculo: { tipo: 'cliente', id: randomUUID() } }],
    ] as const) {
      const resposta = await unidade.post(url, corpo);
      expect(resposta.status, `${url} ${JSON.stringify(corpo)}`).toBe(400);
    }
    const aplicacao = await aplicar(unidade, roteiro.id, { vinculo: null });
    expect((await unidade.post(`/api/roteiros/aplicacoes/${aplicacao.id}/cancelar`, { motivo: 'outro' })).status).toBe(
      400,
    );
    expect((await unidade.get('/api/roteiros/nao-e-id')).status).toBe(400);
  });
});
