/**
 * Funil de potenciais: cadastro, contatos, retornos atrasados, resumo, conversão (início confirmado),
 * isolamento entre unidades, papéis e o evento de conversão.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  dadosDePotencialConvertidoSchema,
  envelopeDeEventoSchema,
  hojeNoFuso,
  type ConversaoDePotencial,
  type Consultora,
  type Interacao,
  type Pagina,
  type Potencial,
  type ResumoPotenciais,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, ouvirEventos, subirEquipe } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;
let outraUnidade: Cliente;
let ouvinte: Awaited<ReturnType<typeof ouvirEventos>>;

beforeAll(async () => {
  app = await subirEquipe();
  diretora = new Cliente(app, novoContexto('diretora'));
  outraUnidade = new Cliente(app, novoContexto('diretora'));
  ouvinte = await ouvirEventos('potencial.*');
});

afterAll(async () => {
  await ouvinte?.fechar();
  await app?.close();
});

/** Data relativa a hoje (no fuso da unidade), em AAAA-MM-DD. */
function dia(deslocamento: number): string {
  const data = new Date(`${hojeNoFuso()}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + deslocamento);
  return data.toISOString().slice(0, 10);
}

/** Cadastra com a maioridade confirmada (obrigatória no cadastro), a menos que o teste diga outra coisa. */
async function criarPotencial(cliente: Cliente, dados: Record<string, unknown>): Promise<Potencial> {
  const resposta = await cliente.post('/api/potenciais', { maioridadeConfirmada: true, ...dados });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Potencial>();
}

async function criarConsultora(cliente: Cliente, dados: Record<string, unknown>): Promise<Consultora> {
  const resposta = await cliente.post('/api/consultoras', dados);
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Consultora>();
}

describe('cadastro e funil', () => {
  it('cria normalizado em "novo contato", lista, busca, edita, arquiva e reabre', async () => {
    const criado = await criarPotencial(diretora, {
      nome: '  Bruna Lima ',
      telefone: '(11) 97777-6666',
      email: 'Bruna@Exemplo.test',
      proximaAcao: 'Agendar apresentação',
    });
    expect(criado).toMatchObject({
      nome: 'Bruna Lima',
      telefone: '11977776666',
      email: 'bruna@exemplo.test',
      etapa: 'novo_contato',
      consultora: null,
      retornoAtrasado: false,
    });

    const busca = await diretora.get('/api/potenciais?busca=bruna');
    expect(busca.json<Pagina<Potencial>>().itens.map((p) => p.id)).toContain(criado.id);

    const editado = await diretora.patch(`/api/potenciais/${criado.id}`, { etapa: 'interessado' });
    expect(editado.json<Potencial>().etapa).toBe('interessado');

    await diretora.patch(`/api/potenciais/${criado.id}`, { etapa: 'arquivado' });
    const emAndamento = await diretora.get('/api/potenciais?busca=bruna');
    expect(emAndamento.json<Pagina<Potencial>>().itens.map((p) => p.id)).not.toContain(criado.id);
    const arquivados = await diretora.get('/api/potenciais?etapa=arquivado&busca=bruna');
    expect(arquivados.json<Pagina<Potencial>>().itens.map((p) => p.id)).toContain(criado.id);

    expect((await diretora.patch(`/api/potenciais/${criado.id}`, { etapa: 'follow_up' })).status).toBe(200);
  });

  it('recusa "início" fora da conversão, campos desconhecidos e iniciadora de outra unidade', async () => {
    const criado = await criarPotencial(diretora, { nome: 'Lohayne' });
    const comInicio = await diretora.patch(`/api/potenciais/${criado.id}`, { etapa: 'inicio' });
    expect(comInicio.status).toBe(400);
    const comConsultora = await diretora.patch(`/api/potenciais/${criado.id}`, { consultoraId: criado.id });
    expect(comConsultora.status).toBe(400);

    const deOutraUnidade = await criarConsultora(outraUnidade, { nome: 'Consultora de outra unidade' });
    const invalida = await diretora.post('/api/potenciais', {
      nome: 'Vitor',
      iniciadoraId: deOutraUnidade.id,
      maioridadeConfirmada: true,
    });
    expect(invalida.status).toBe(422);
    expect(invalida.json()).toMatchObject({ codigo: 'INICIADORA_INVALIDA' });
  });
});

describe('confirmação de maioridade (LGPD: menores de 18 anos não entram)', () => {
  it('cadastro sem a confirmação é recusado com o erro no campo', async () => {
    for (const corpo of [{ nome: 'Sem confirmação' }, { nome: 'Desmarcada', maioridadeConfirmada: false }]) {
      const resposta = await diretora.post('/api/potenciais', corpo);
      expect(resposta.status).toBe(400);
      const erro = resposta.json<{ codigo: string; erros: { campo: string; mensagem: string }[] }>();
      expect(erro.codigo).toBe('VALIDACAO');
      expect(erro.erros).toContainEqual(
        expect.objectContaining({
          campo: 'maioridadeConfirmada',
          mensagem: 'Confirme que a pessoa tem 18 anos ou mais.',
        }),
      );
    }
  });

  it('quem confirmou não vem do corpo: maioridadeConfirmadaPor no corpo é recusado', async () => {
    const resposta = await diretora.post('/api/potenciais', {
      nome: 'Autoria forjada',
      maioridadeConfirmada: true,
      maioridadeConfirmadaPor: outraUnidade.contexto.usuarioId,
    });
    expect(resposta.status).toBe(400);
    expect(resposta.json()).toMatchObject({ codigo: 'VALIDACAO' });
  });

  it('cadastro válido grava a data e o usuário do token como quem confirmou', async () => {
    const antes = Date.now();
    const criado = await criarPotencial(diretora, { nome: 'Maioridade confirmada' });
    expect(criado.maioridadeConfirmadaPor).toBe(diretora.contexto.usuarioId);
    expect(criado.maioridadeConfirmadaEm).not.toBeNull();
    expect(Date.parse(criado.maioridadeConfirmadaEm ?? '')).toBeGreaterThanOrEqual(antes - 60_000);

    // A confirmação é do cadastro: a edição não aceita o campo e não apaga o que foi gravado.
    const edicao = await diretora.patch(`/api/potenciais/${criado.id}`, { maioridadeConfirmada: true });
    expect(edicao.status).toBe(400);
    const lido = await diretora.get(`/api/potenciais/${criado.id}`);
    expect(lido.json<Potencial>()).toMatchObject({
      maioridadeConfirmadaPor: diretora.contexto.usuarioId,
      maioridadeConfirmadaEm: criado.maioridadeConfirmadaEm,
    });
  });
});

describe('contatos', () => {
  it('registra o contato com quem registrou (do token) e atualiza o potencial', async () => {
    const criado = await criarPotencial(diretora, { nome: 'Edineide' });
    const contato = await diretora.post(`/api/potenciais/${criado.id}/interacoes`, {
      canal: 'whatsapp',
      resposta: 'Pediu para falar semana que vem',
      interesse: 'medio',
      etapa: 'abordado',
      proximaAcao: 'Retomar conversa',
      proximoContatoEm: dia(7),
    });
    expect(contato.status, JSON.stringify(contato.corpo)).toBe(201);
    expect(contato.json<Interacao>()).toMatchObject({
      ocorridoEm: hojeNoFuso(),
      canal: 'whatsapp',
      etapaNova: 'abordado',
      registradaPor: { id: diretora.contexto.usuarioId, nome: 'Diretora Teste' },
    });

    const atualizado = (await diretora.get(`/api/potenciais/${criado.id}`)).json<Potencial>();
    expect(atualizado).toMatchObject({
      etapa: 'abordado',
      proximaAcao: 'Retomar conversa',
      proximoContatoEm: dia(7),
      ultimoContatoEm: hojeNoFuso(),
    });

    // Contato retroativo entra no histórico, mas não "volta" o último contato.
    await diretora.post(`/api/potenciais/${criado.id}/interacoes`, { canal: 'telefone', ocorridoEm: dia(-3) });
    const historico = (await diretora.get(`/api/potenciais/${criado.id}/interacoes`)).json<Interacao[]>();
    expect(historico.map((i) => i.ocorridoEm)).toEqual([hojeNoFuso(), dia(-3)]);
    expect((await diretora.get(`/api/potenciais/${criado.id}`)).json<Potencial>().ultimoContatoEm).toBe(hojeNoFuso());
  });

  it('recusa contato no futuro, sem canal ou com autor no corpo', async () => {
    const criado = await criarPotencial(diretora, { nome: 'Tayara' });
    const futuro = await diretora.post(`/api/potenciais/${criado.id}/interacoes`, {
      canal: 'whatsapp',
      ocorridoEm: dia(1),
    });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });
    expect((await diretora.post(`/api/potenciais/${criado.id}/interacoes`, {})).status).toBe(400);
    const comAutor = await diretora.post(`/api/potenciais/${criado.id}/interacoes`, {
      canal: 'whatsapp',
      registradaPor: crypto.randomUUID(),
    });
    expect(comAutor.status).toBe(400);
  });
});

describe('retornos atrasados e resumo', () => {
  it('atrasado = próximo contato antes de hoje com o funil em andamento', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const atrasado = await criarPotencial(unidade, { nome: 'Atrasada', proximoContatoEm: dia(-2) });
    const emDia = await criarPotencial(unidade, { nome: 'Em dia', proximoContatoEm: dia(0) });
    const arquivada = await criarPotencial(unidade, { nome: 'Arquivada', proximoContatoEm: dia(-5) });
    await unidade.patch(`/api/potenciais/${arquivada.id}`, { etapa: 'arquivado' });

    expect(atrasado.retornoAtrasado).toBe(true);
    expect(emDia.retornoAtrasado).toBe(false);
    const lista = (await unidade.get('/api/potenciais?atrasados=true')).json<Pagina<Potencial>>();
    expect(lista.itens.map((p) => p.nome)).toEqual(['Atrasada']);
    // Na lista padrão, o atrasado vem primeiro (próximo contato mais antigo).
    expect((await unidade.get('/api/potenciais')).json<Pagina<Potencial>>().itens[0]?.nome).toBe('Atrasada');

    await unidade.post(`/api/potenciais/${emDia.id}/interacoes`, { canal: 'presencial' });
    const resumo = (await unidade.get('/api/potenciais/resumo')).json<ResumoPotenciais>();
    expect(resumo).toMatchObject({ contatosHoje: 1, iniciosNoMes: 0, retornosAtrasados: 1, emAndamento: 2 });
    expect(resumo.porEtapa).toEqual(
      expect.arrayContaining([
        { etapa: 'novo_contato', quantidade: 2 },
        { etapa: 'arquivado', quantidade: 1 },
      ]),
    );
  });
});

describe('conversão (início confirmado)', () => {
  it('cria a consultora com os dados do potencial, sem repetir o cadastro', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const iniciadora = await criarConsultora(unidade, { nome: 'Beltrana' });
    const potencial = await criarPotencial(unidade, {
      nome: 'Priscila',
      telefone: '11966665555',
      email: 'priscila@exemplo.test',
      iniciadoraId: iniciadora.id,
      proximaAcao: 'Confirmar o kit',
      proximoContatoEm: dia(2),
    });

    const resposta = await unidade.post(`/api/potenciais/${potencial.id}/conversao`, {
      modo: 'criar',
      codigoMk: 'pr001',
    });
    expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(200);
    const { potencial: convertido, consultora } = resposta.json<ConversaoDePotencial>();
    expect(consultora).toMatchObject({
      nome: 'Priscila',
      telefone: '11966665555',
      email: 'priscila@exemplo.test',
      codigoMk: 'PR001',
      dataInicio: hojeNoFuso(),
      iniciadora: { id: iniciadora.id, nome: 'Beltrana' },
    });
    // O funil termina: sem próxima ação nem retorno pendente.
    expect(convertido).toMatchObject({
      etapa: 'inicio',
      consultora: { id: consultora.id, nome: 'Priscila' },
      proximaAcao: null,
      proximoContatoEm: null,
    });
    expect(convertido.convertidoEm).not.toBeNull();

    // A consultora existe de verdade no cadastro e o início conta no mês.
    expect((await unidade.get(`/api/consultoras/${consultora.id}`)).status).toBe(200);
    expect((await unidade.get('/api/potenciais/resumo')).json<ResumoPotenciais>().iniciosNoMes).toBe(1);

    // Convertido é somente leitura: nem outra conversão, nem edição, nem contato.
    const deNovo = await unidade.post(`/api/potenciais/${potencial.id}/conversao`, { modo: 'criar' });
    expect(deNovo.status).toBe(409);
    expect(deNovo.json()).toMatchObject({ codigo: 'POTENCIAL_JA_CONVERTIDO' });
    expect((await unidade.patch(`/api/potenciais/${potencial.id}`, { nome: 'Outra' })).status).toBe(409);
    expect((await unidade.post(`/api/potenciais/${potencial.id}/interacoes`, { canal: 'whatsapp' })).status).toBe(409);
  });

  it('vincula uma consultora já cadastrada, uma única vez, e só da mesma unidade', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const existente = await criarConsultora(unidade, { nome: 'Janaína' });
    const primeiro = await criarPotencial(unidade, { nome: 'Janaína' });
    const segundo = await criarPotencial(unidade, { nome: 'Janaína (duplicado)' });

    const vinculo = await unidade.post(`/api/potenciais/${primeiro.id}/conversao`, {
      modo: 'vincular',
      consultoraId: existente.id,
    });
    expect(vinculo.status).toBe(200);
    expect(vinculo.json<ConversaoDePotencial>().consultora.id).toBe(existente.id);

    const repetido = await unidade.post(`/api/potenciais/${segundo.id}/conversao`, {
      modo: 'vincular',
      consultoraId: existente.id,
    });
    expect(repetido.status).toBe(409);
    expect(repetido.json()).toMatchObject({ codigo: 'CONSULTORA_JA_VINCULADA' });

    const deFora = await criarConsultora(outraUnidade, { nome: 'De fora' });
    const invalida = await unidade.post(`/api/potenciais/${segundo.id}/conversao`, {
      modo: 'vincular',
      consultoraId: deFora.id,
    });
    expect(invalida.status).toBe(422);
    expect(invalida.json()).toMatchObject({ codigo: 'CONSULTORA_INVALIDA' });
  });

  it('código MK repetido desfaz tudo: nem consultora nova, nem potencial convertido', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarConsultora(unidade, { nome: 'Dona do código', codigoMk: 'DUP01' });
    const potencial = await criarPotencial(unidade, { nome: 'Sem sorte' });
    const resposta = await unidade.post(`/api/potenciais/${potencial.id}/conversao`, {
      modo: 'criar',
      codigoMk: 'DUP01',
    });
    expect(resposta.status).toBe(409);
    expect(resposta.json()).toMatchObject({ codigo: 'CODIGO_MK_DUPLICADO' });
    expect((await unidade.get(`/api/potenciais/${potencial.id}`)).json<Potencial>().etapa).toBe('novo_contato');
    const consultoras = (await unidade.get('/api/consultoras?busca=Sem sorte')).json<Pagina<Consultora>>();
    expect(consultoras.total).toBe(0);
  });

  it('duas conversões ao mesmo tempo: exatamente uma vence', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const potencial = await criarPotencial(unidade, { nome: 'Concorrida' });
    const respostas = await Promise.all([
      unidade.post(`/api/potenciais/${potencial.id}/conversao`, { modo: 'criar' }),
      unidade.post(`/api/potenciais/${potencial.id}/conversao`, { modo: 'criar' }),
    ]);
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    const consultoras = (await unidade.get('/api/consultoras?busca=Concorrida')).json<Pagina<Consultora>>();
    expect(consultoras.total).toBe(1);
  });

  it('publica potencial.convertido só com ids e datas', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const potencial = await criarPotencial(unidade, { nome: 'Evento Teste', telefone: '11955554444' });
    const { consultora } = (
      await unidade.post(`/api/potenciais/${potencial.id}/conversao`, { modo: 'criar' })
    ).json<ConversaoDePotencial>();

    const recebido = await ouvinte.esperar(
      (e) => e.tipo === 'potencial.convertido' && (e.dados as { potencialId: string }).potencialId === potencial.id,
    );
    expect(envelopeDeEventoSchema.parse(recebido.envelope)).toMatchObject({
      tipo: 'potencial.convertido',
      versao: 1,
      origem: 'equipe',
      unidadeId: unidade.contexto.unidadeId,
    });
    expect(dadosDePotencialConvertidoSchema.parse(recebido.envelope.dados)).toMatchObject({
      consultoraId: consultora.id,
      consultoraCriada: true,
      dataInicio: hojeNoFuso(),
    });
    expect(JSON.stringify(recebido.envelope)).not.toMatch(/Evento Teste|955554444/);
  });
});

describe('ordenação pelo cabeçalho', () => {
  it('ordena pelo nome, pela etapa na ordem do funil e pelo retorno, com quem não tem retorno no fim', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    await criarPotencial(unidade, { nome: 'Lia', etapa: 'interessado', proximoContatoEm: dia(3) });
    await criarPotencial(unidade, { nome: 'Ana', etapa: 'abordado' });
    await criarPotencial(unidade, { nome: 'Rita', etapa: 'novo_contato', proximoContatoEm: dia(1) });
    await criarPotencial(unidade, { nome: 'Bete', etapa: 'follow_up', proximoContatoEm: dia(5) });
    await criarPotencial(unidade, { nome: 'Cris', etapa: 'abordado', proximoContatoEm: dia(1) });
    const nomes = async (consulta: string) =>
      (await unidade.get(`/api/potenciais?${consulta}`)).json<Pagina<Potencial>>().itens.map((p) => p.nome);

    // O empate segue a ordem de sempre: retorno mais cedo primeiro, sem retorno no fim, depois o nome.
    expect(await nomes('ordenarPor=etapa')).toEqual(['Rita', 'Cris', 'Ana', 'Lia', 'Bete']);
    expect(await nomes('ordenarPor=etapa&sentido=decrescente')).toEqual(['Bete', 'Lia', 'Cris', 'Ana', 'Rita']);
    expect(await nomes('ordenarPor=proximoContatoEm&sentido=decrescente')).toEqual([
      'Bete',
      'Lia',
      'Cris',
      'Rita',
      'Ana',
    ]);
    expect(await nomes('ordenarPor=nome')).toEqual(['Ana', 'Bete', 'Cris', 'Lia', 'Rita']);
    expect((await unidade.get('/api/potenciais?ordenarPor=telefone')).status).toBe(400);
  });
});

describe('busca em lote por IDs', () => {
  it('traz os potenciais pedidos, de qualquer etapa com etapa=todas, e nunca os de outra unidade', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const aberto = await criarPotencial(unidade, { nome: 'Aberto' });
    const arquivado = await criarPotencial(unidade, { nome: 'Arquivado' });
    await unidade.patch(`/api/potenciais/${arquivado.id}`, { etapa: 'arquivado' });
    const deFora = await criarPotencial(outraUnidade, { nome: 'De fora' });

    const ids = [aberto.id, arquivado.id, deFora.id].join(',');
    const lote = (await unidade.get(`/api/potenciais?ids=${ids}&etapa=todas`)).json<Pagina<Potencial>>();
    expect(lote.itens.map((p) => p.nome).sort((a, b) => a.localeCompare(b))).toEqual(['Aberto', 'Arquivado']);
    expect((await unidade.get('/api/potenciais?ids=x')).status).toBe(400);
  });
});

describe('isolamento e papéis', () => {
  it('potencial de outra unidade não existe para quem está fora dela', async () => {
    const criado = await criarPotencial(diretora, { nome: 'Só da unidade A' });
    expect((await outraUnidade.get(`/api/potenciais/${criado.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/potenciais/${criado.id}`, { nome: 'Outro nome' })).status).toBe(404);
    expect((await outraUnidade.post(`/api/potenciais/${criado.id}/interacoes`, { canal: 'whatsapp' })).status).toBe(
      404,
    );
    expect((await outraUnidade.post(`/api/potenciais/${criado.id}/conversao`, { modo: 'criar' })).status).toBe(404);
    expect((await outraUnidade.get(`/api/potenciais/${criado.id}/interacoes`)).status).toBe(404);
    const lista = (await outraUnidade.get('/api/potenciais?busca=unidade A')).json<Pagina<Potencial>>();
    expect(lista.total).toBe(0);
  });

  it('administrador gere o funil; consultora não enxerga', async () => {
    const administrador = new Cliente(app, novoContexto('administrador', diretora.contexto.unidadeId));
    expect((await administrador.get('/api/potenciais')).status).toBe(200);
    const consultora = new Cliente(app, novoContexto('consultora', diretora.contexto.unidadeId));
    expect((await consultora.get('/api/potenciais')).status).toBe(403);
    expect((await consultora.post('/api/potenciais', { nome: 'Tentativa', maioridadeConfirmada: true })).status).toBe(
      403,
    );
  });
});
