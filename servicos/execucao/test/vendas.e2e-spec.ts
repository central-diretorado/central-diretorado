/**
 * Vendas (tela 05, segunda parte): catálogo de produtos, venda com itens, recebimentos (saldo, remoção, alterações
 * simultâneas), cancelamento com motivo e estorno, registro de novo (substituição), indicadores do mês sem as
 * canceladas, isolamento entre unidades e papéis.
 */
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  hojeNoFuso,
  mesDoDia,
  somarDias,
  type Cliente as FichaDaCliente,
  type Pagina,
  type Produto,
  type ResumoDasVendas,
  type Venda,
} from '@central/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Cliente, novoContexto, subirExecucao } from './utilitarios.js';

let app: NestFastifyApplication;
let diretora: Cliente;
let outraUnidade: Cliente;
let batom: Produto;
let base: Produto;
let ana: FichaDaCliente;

const hoje = hojeNoFuso();
const ontem = somarDias(hoje, -1);

beforeAll(async () => {
  app = await subirExecucao();
  diretora = new Cliente(app, novoContexto('diretora'));
  outraUnidade = new Cliente(app, novoContexto('diretora'));
  batom = await criarProduto(diretora, { nome: 'Batom Cremoso', precoEmCentavos: 4990, custoEmCentavos: 2500 });
  base = await criarProduto(diretora, { nome: 'Base Líquida', precoEmCentavos: 8990 });
  ana = await criarCliente(diretora, 'Ana Exemplo');
});

afterAll(async () => {
  await app?.close();
});

async function criarProduto(quem: Cliente, dados: Record<string, unknown>): Promise<Produto> {
  const resposta = await quem.post('/api/produtos', dados);
  if (resposta.status !== 201)
    throw new Error(`Produto não criado: ${resposta.status} ${JSON.stringify(resposta.corpo)}`);
  return resposta.json<Produto>();
}

async function criarCliente(quem: Cliente, nome: string): Promise<FichaDaCliente> {
  const resposta = await quem.post('/api/clientes', { nome, maioridadeConfirmada: true });
  if (resposta.status !== 201) throw new Error(`Cliente não criada: ${resposta.status}`);
  return resposta.json<FichaDaCliente>();
}

const item = (produto: Produto, quantidade = 1, extras: Record<string, unknown> = {}) => ({
  produtoId: produto.id,
  quantidade,
  precoUnitarioEmCentavos: produto.precoEmCentavos,
  custoUnitarioEmCentavos: produto.custoEmCentavos,
  ...extras,
});

async function vender(quem: Cliente, dados: Record<string, unknown> = {}): Promise<Venda> {
  const resposta = await quem.post('/api/vendas', { clienteId: ana.id, data: hoje, itens: [item(batom, 2)], ...dados });
  expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
  return resposta.json<Venda>();
}

const receber = (quem: Cliente, id: string, valorEmCentavos: number, data = hoje) =>
  quem.post(`/api/vendas/${id}/recebimentos`, { data, valorEmCentavos });

const cancelar = (quem: Cliente, id: string, dados: Record<string, unknown>) =>
  quem.post(`/api/vendas/${id}/cancelar`, dados);

describe('catálogo de produtos', () => {
  it('cria, busca, edita, arquiva e desarquiva; o nome é único na unidade sem diferença de maiúsculas', async () => {
    const criado = await criarProduto(diretora, { nome: '  Máscara de Cílios ', precoEmCentavos: 5990 });
    expect(criado).toMatchObject({ nome: 'Máscara de Cílios', precoEmCentavos: 5990, custoEmCentavos: null });
    const repetido = await diretora.post('/api/produtos', { nome: 'MÁSCARA DE CÍLIOS', precoEmCentavos: 1 });
    expect(repetido.status).toBe(409);
    expect(repetido.json()).toMatchObject({ codigo: 'PRODUTO_DUPLICADO' });

    const editado = await diretora.patch(`/api/produtos/${criado.id}`, { custoEmCentavos: 3000 });
    expect(editado.json<Produto>()).toMatchObject({ custoEmCentavos: 3000, precoEmCentavos: 5990 });
    expect((await diretora.post(`/api/produtos/${criado.id}/arquivar`)).json<Produto>().arquivadoEm).not.toBeNull();
    expect((await diretora.patch(`/api/produtos/${criado.id}`, { precoEmCentavos: 1 })).status).toBe(409);
    const ativos = (await diretora.get('/api/produtos?busca=c%C3%ADlios')).json<Pagina<Produto>>();
    expect(ativos.total).toBe(0);
    const arquivados = (await diretora.get('/api/produtos?situacao=arquivados')).json<Pagina<Produto>>();
    expect(arquivados.itens.map((produto) => produto.id)).toContain(criado.id);
    expect((await diretora.post(`/api/produtos/${criado.id}/desarquivar`)).json<Produto>().arquivadoEm).toBeNull();
  });

  it('recusa valor quebrado ou negativo, campo desconhecido e unidade no corpo', async () => {
    expect((await diretora.post('/api/produtos', { nome: 'Pó', precoEmCentavos: 10.5 })).status).toBe(400);
    expect((await diretora.post('/api/produtos', { nome: 'Pó', precoEmCentavos: -1 })).status).toBe(400);
    expect(
      (await diretora.post('/api/produtos', { nome: 'Pó', precoEmCentavos: 1, unidadeId: diretora.contexto.unidadeId }))
        .status,
    ).toBe(400);
  });
});

describe('ordenação pelo cabeçalho', () => {
  it('ordena as vendas pela data nos dois sentidos e os produtos pelo nome (sem diferença de maiúsculas) ou pelo preço', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const pente = await criarProduto(unidade, { nome: 'Pente', precoEmCentavos: 1500 });
    const creme = await criarProduto(unidade, { nome: 'creme Facial', precoEmCentavos: 9900 });
    const batom = await criarProduto(unidade, { nome: 'Batom Matte', precoEmCentavos: 3000 });
    const bia = await criarCliente(unidade, 'Bia Exemplo');
    const venderEm = async (data: string, produto: Produto) => {
      const resposta = await unidade.post('/api/vendas', { clienteId: bia.id, data, itens: [item(produto)] });
      expect(resposta.status, JSON.stringify(resposta.corpo)).toBe(201);
      return resposta.json<Venda>().id;
    };
    const antiga = await venderEm(somarDias(hoje, -3), pente);
    const recente = await venderEm(hoje, creme);
    const meio = await venderEm(ontem, batom);
    const vendas = async (consulta: string) =>
      (await unidade.get(`/api/vendas?${consulta}`)).json<Pagina<Venda>>().itens.map((venda) => venda.id);
    const produtos = async (consulta: string) =>
      (await unidade.get(`/api/produtos?${consulta}`)).json<Pagina<Produto>>().itens.map((produto) => produto.nome);

    expect(await vendas('')).toEqual([recente, meio, antiga]);
    expect(await vendas('ordenarPor=data')).toEqual([antiga, meio, recente]);
    expect(await vendas('ordenarPor=data&sentido=decrescente')).toEqual([recente, meio, antiga]);
    expect((await unidade.get('/api/vendas?ordenarPor=total')).status).toBe(400);

    expect(await produtos('ordenarPor=nome&sentido=decrescente')).toEqual(['Pente', 'creme Facial', 'Batom Matte']);
    expect(await produtos('ordenarPor=precoEmCentavos')).toEqual(['Pente', 'Batom Matte', 'creme Facial']);
    expect(await produtos('ordenarPor=precoEmCentavos&sentido=decrescente')).toEqual([
      'creme Facial',
      'Batom Matte',
      'Pente',
    ]);
    expect((await unidade.get('/api/produtos?ordenarPor=custoEmCentavos')).status).toBe(400);
  });
});

describe('venda', () => {
  it('grava itens com o nome do catálogo e os valores da hora, calcula total, custo e situação', async () => {
    const venda = await vender(diretora, {
      itens: [item(batom, 2), item(base, 1, { precoUnitarioEmCentavos: 7990 })],
    });
    expect(venda).toMatchObject({
      clienteId: ana.id,
      nomeDaCliente: 'Ana Exemplo',
      data: hoje,
      totalEmCentavos: 2 * 4990 + 7990,
      custoEmCentavos: null, // a base não tem custo
      recebidoEmCentavos: 0,
      saldoEmCentavos: 2 * 4990 + 7990,
      situacao: 'a_receber',
      movimentos: [],
      cancelamento: null,
      substituiVendaId: null,
      substituidaPorVendaId: null,
      registradaPorNome: 'Diretora Teste',
    });
    expect(venda.itens.map((i) => [i.nomeDoProduto, i.quantidade, i.totalEmCentavos])).toEqual([
      ['Batom Cremoso', 2, 9980],
      ['Base Líquida', 1, 7990],
    ]);
    // Mudar o catálogo depois não altera a venda.
    await diretora.patch(`/api/produtos/${batom.id}`, { nome: 'Batom Cremoso Novo', precoEmCentavos: 5990 });
    const relida = (await diretora.get(`/api/vendas/${venda.id}`)).json<Venda>();
    expect(relida.itens[0]).toMatchObject({ nomeDoProduto: 'Batom Cremoso', precoUnitarioEmCentavos: 4990 });
    await diretora.patch(`/api/produtos/${batom.id}`, { nome: 'Batom Cremoso', precoEmCentavos: 4990 });
  });

  it('recusa data no futuro, cliente inexistente ou arquivada, produto de fora ou arquivado e campos a mais', async () => {
    const futuro = await diretora.post('/api/vendas', {
      clienteId: ana.id,
      data: somarDias(hoje, 1),
      itens: [item(batom)],
    });
    expect(futuro.status).toBe(422);
    expect(futuro.json()).toMatchObject({ codigo: 'DATA_NO_FUTURO' });

    const semCliente = await diretora.post('/api/vendas', {
      clienteId: '0190a7c4-0000-7000-8000-000000000001',
      data: hoje,
      itens: [item(batom)],
    });
    expect(semCliente.status).toBe(404);

    const arquivada = await criarCliente(diretora, 'Cliente Arquivada');
    await diretora.post(`/api/clientes/${arquivada.id}/arquivar`);
    expect(
      (await diretora.post('/api/vendas', { clienteId: arquivada.id, data: hoje, itens: [item(batom)] })).status,
    ).toBe(409);

    const deFora = await criarProduto(outraUnidade, { nome: 'Produto de Outra Unidade', precoEmCentavos: 100 });
    const guardado = await criarProduto(diretora, { nome: 'Produto Guardado', precoEmCentavos: 100 });
    await diretora.post(`/api/produtos/${guardado.id}/arquivar`);
    const indisponivel = await diretora.post('/api/vendas', {
      clienteId: ana.id,
      data: hoje,
      itens: [item(batom), item(deFora), item(guardado)],
    });
    expect(indisponivel.status).toBe(422);
    expect(indisponivel.json()).toMatchObject({
      codigo: 'PRODUTO_INDISPONIVEL',
      erros: [
        { campo: 'itens.1.produtoId', mensagem: 'Produto não encontrado.' },
        { campo: 'itens.2.produtoId', mensagem: 'Produto arquivado: desarquive no catálogo.' },
      ],
    });

    expect((await diretora.post('/api/vendas', { clienteId: ana.id, data: hoje, itens: [] })).status).toBe(400);
    const comNome = await diretora.post('/api/vendas', {
      clienteId: ana.id,
      data: hoje,
      itens: [{ ...item(batom), nomeDoProduto: 'Outro nome' }],
    });
    expect(comNome.status).toBe(400);
    expect(
      (await diretora.post('/api/vendas', { clienteId: ana.id, data: hoje, itens: [item(batom)], observacoes: 'x' }))
        .status,
    ).toBe(400);
  });
});

describe('recebimentos', () => {
  it('recebe em partes até o total; o saldo limita o valor e a venda fica recebida', async () => {
    const venda = await vender(diretora); // 2 x 49,90 = 99,80
    const primeira = await receber(diretora, venda.id, 5000, ontem);
    expect(primeira.status).toBe(201);
    expect(primeira.json<Venda>()).toMatchObject({
      recebidoEmCentavos: 5000,
      saldoEmCentavos: 4980,
      situacao: 'a_receber',
    });

    const demais = await receber(diretora, venda.id, 4981);
    expect(demais.status).toBe(422);
    expect(demais.json()).toMatchObject({
      codigo: 'VALOR_ACIMA_DO_SALDO',
      erros: [{ campo: 'valorEmCentavos', mensagem: 'Falta receber R$ 49,80.' }],
    });

    const quitada = (await receber(diretora, venda.id, 4980)).json<Venda>();
    expect(quitada).toMatchObject({ recebidoEmCentavos: 9980, saldoEmCentavos: 0, situacao: 'recebida' });
    expect(quitada.movimentos.map((m) => [m.tipo, m.valorEmCentavos, m.registradoPorNome])).toEqual([
      ['recebimento', 5000, 'Diretora Teste'],
      ['recebimento', 4980, 'Diretora Teste'],
    ]);
    expect((await receber(diretora, venda.id, 1)).status).toBe(409);
  });

  it('recusa data no futuro e valor zero; o lançado por engano é removido e continua no histórico', async () => {
    const venda = await vender(diretora);
    expect((await receber(diretora, venda.id, 100, somarDias(hoje, 1))).status).toBe(422);
    expect((await receber(diretora, venda.id, 0)).status).toBe(400);

    const recebida = (await receber(diretora, venda.id, 9980)).json<Venda>();
    const [lancamento] = recebida.movimentos;
    const removida = await diretora.post(`/api/vendas/${venda.id}/recebimentos/${lancamento!.id}/remover`);
    expect(removida.status).toBe(200);
    expect(removida.json<Venda>()).toMatchObject({ recebidoEmCentavos: 0, situacao: 'a_receber' });
    expect(removida.json<Venda>().movimentos[0]).toMatchObject({ removidoPorNome: 'Diretora Teste' });
    // Remover de novo não muda nada.
    expect((await diretora.post(`/api/vendas/${venda.id}/recebimentos/${lancamento!.id}/remover`)).status).toBe(200);
    expect(
      (await diretora.post(`/api/vendas/${venda.id}/recebimentos/0190a7c4-0000-7000-8000-000000000001/remover`)).status,
    ).toBe(404);
  });

  it('dois recebimentos do saldo inteiro ao mesmo tempo: a linha fica bloqueada e só um entra', async () => {
    const venda = await vender(diretora);
    const respostas = await Promise.all([receber(diretora, venda.id, 9980), receber(diretora, venda.id, 9980)]);
    expect(respostas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect((await diretora.get(`/api/vendas/${venda.id}`)).json<Venda>().recebidoEmCentavos).toBe(9980);
  });
});

describe('cancelamento e registro de novo', () => {
  it('erro de lançamento: sem recebimento cancela direto; com recebimento, pede para remover antes', async () => {
    const venda = await vender(diretora);
    await receber(diretora, venda.id, 1000);
    const bloqueado = await cancelar(diretora, venda.id, { motivo: 'erro_de_lancamento' });
    expect(bloqueado.status).toBe(409);
    expect(bloqueado.json()).toMatchObject({ codigo: 'VENDA_COM_RECEBIMENTOS' });

    const [recebimento] = (await diretora.get(`/api/vendas/${venda.id}`)).json<Venda>().movimentos;
    await diretora.post(`/api/vendas/${venda.id}/recebimentos/${recebimento!.id}/remover`);
    const cancelada = await cancelar(diretora, venda.id, { motivo: 'erro_de_lancamento' });
    expect(cancelada.status).toBe(200);
    expect(cancelada.json<Venda>()).toMatchObject({
      situacao: 'cancelada',
      saldoEmCentavos: 0,
      cancelamento: { motivo: 'erro_de_lancamento', canceladaPorNome: 'Diretora Teste' },
    });
    // Cancelada é somente leitura.
    expect((await receber(diretora, venda.id, 100)).status).toBe(409);
    expect((await cancelar(diretora, venda.id, { motivo: 'devolucao' })).status).toBe(409);
  });

  it('devolução: o recebido vira estorno com data e valor, e o histórico mostra a entrada e a saída', async () => {
    const venda = await vender(diretora);
    await receber(diretora, venda.id, 3000, ontem);
    await receber(diretora, venda.id, 2000, hoje);

    const semData = await cancelar(diretora, venda.id, { motivo: 'devolucao' });
    expect(semData.status).toBe(422);
    expect(semData.json()).toMatchObject({ erros: [{ campo: 'dataDoEstorno' }] });
    expect((await cancelar(diretora, venda.id, { motivo: 'devolucao', dataDoEstorno: ontem })).status).toBe(422);
    expect(
      (await cancelar(diretora, venda.id, { motivo: 'devolucao', dataDoEstorno: somarDias(hoje, 1) })).status,
    ).toBe(422);

    const cancelada = (await cancelar(diretora, venda.id, { motivo: 'devolucao', dataDoEstorno: hoje })).json<Venda>();
    expect(cancelada).toMatchObject({ situacao: 'cancelada', recebidoEmCentavos: 0 });
    expect(cancelada.movimentos.map((m) => [m.tipo, m.valorEmCentavos])).toEqual([
      ['recebimento', 3000],
      ['recebimento', 2000],
      ['estorno', 5000],
    ]);
    // O histórico de uma cancelada é fechado: o recebimento não é removido depois.
    const [primeiro] = cancelada.movimentos;
    expect((await diretora.post(`/api/vendas/${venda.id}/recebimentos/${primeiro!.id}/remover`)).status).toBe(409);
  });

  it('registrar de novo guarda o ID da cancelada, a cancelada mostra quem a substituiu e só vale uma vez', async () => {
    const original = await vender(diretora);
    await cancelar(diretora, original.id, { motivo: 'erro_de_lancamento' });
    const nova = await vender(diretora, { substituiVendaId: original.id, itens: [item(batom, 1)] });
    expect(nova.substituiVendaId).toBe(original.id);
    expect((await diretora.get(`/api/vendas/${original.id}`)).json<Venda>().substituidaPorVendaId).toBe(nova.id);

    const segunda = await diretora.post('/api/vendas', {
      clienteId: ana.id,
      data: hoje,
      itens: [item(batom)],
      substituiVendaId: original.id,
    });
    expect(segunda.status).toBe(409);
    expect(segunda.json()).toMatchObject({ codigo: 'VENDA_JA_SUBSTITUIDA' });
  });

  it('só uma cancelada pode ser registrada de novo', async () => {
    const ativa = await vender(diretora);
    const resposta = await diretora.post('/api/vendas', {
      clienteId: ana.id,
      data: hoje,
      itens: [item(batom)],
      substituiVendaId: ativa.id,
    });
    expect(resposta.status).toBe(409);
    expect(resposta.json()).toMatchObject({ codigo: 'VENDA_NAO_CANCELADA' });
  });
});

describe('indicadores do mês', () => {
  it('somam vendido, custo, recebido e a receber em reais, sem as canceladas; lucro só sem item sem custo', async () => {
    const unidade = new Cliente(app, novoContexto('diretora'));
    const produtoComCusto = await criarProduto(unidade, {
      nome: 'Sérum',
      precoEmCentavos: 10000,
      custoEmCentavos: 6000,
    });
    const produtoSemCusto = await criarProduto(unidade, { nome: 'Tônico', precoEmCentavos: 3000 });
    const bia = await criarCliente(unidade, 'Bia Exemplo');
    const caio = await criarCliente(unidade, 'Caio Exemplo');
    const novaVenda = async (clienteId: string, itens: unknown[]) =>
      (await unidade.post('/api/vendas', { clienteId, data: hoje, itens })).json<Venda>();

    const primeira = await novaVenda(bia.id, [item(produtoComCusto, 2)]); // 200,00, custo 120,00
    await receber(unidade, primeira.id, 5000);
    await novaVenda(caio.id, [item(produtoComCusto, 1)]); // 100,00, custo 60,00
    const cancelada = await novaVenda(bia.id, [item(produtoComCusto, 5)]);
    await receber(unidade, cancelada.id, 10000);
    await cancelar(unidade, cancelada.id, { motivo: 'desistencia', dataDoEstorno: hoje });

    const mes = mesDoDia(hoje);
    let resumo = (await unidade.get(`/api/vendas/resumo?mes=${mes}`)).json<ResumoDasVendas>();
    expect(resumo).toEqual({
      mes,
      quantidadeDeVendas: 2,
      clientesAtendidas: 2,
      vendidoEmCentavos: 30000,
      custoEmCentavos: 18000,
      itensSemCusto: 0,
      lucroBrutoEmCentavos: 12000,
      recebidoNoMesEmCentavos: 5000,
      aReceberEmCentavos: 25000,
    });

    await novaVenda(caio.id, [item(produtoSemCusto, 1)]);
    resumo = (await unidade.get(`/api/vendas/resumo?mes=${mes}`)).json<ResumoDasVendas>();
    expect(resumo).toMatchObject({ vendidoEmCentavos: 33000, itensSemCusto: 1, lucroBrutoEmCentavos: null });

    // A lista filtra por mês, cliente e situação.
    const aReceber = (await unidade.get(`/api/vendas?mes=${mes}&situacao=a_receber`)).json<Pagina<Venda>>();
    expect(aReceber.total).toBe(3);
    const canceladas = (await unidade.get(`/api/vendas?situacao=canceladas&clienteId=${bia.id}`)).json<Pagina<Venda>>();
    expect(canceladas.itens.map((venda) => venda.id)).toEqual([cancelada.id]);
    const outroMes = (await unidade.get('/api/vendas/resumo?mes=2001-01')).json<ResumoDasVendas>();
    expect(outroMes).toMatchObject({ quantidadeDeVendas: 0, vendidoEmCentavos: 0, lucroBrutoEmCentavos: 0 });
    expect((await unidade.get('/api/vendas/resumo?mes=2026-13')).status).toBe(400);
    expect((await unidade.get('/api/vendas/resumo')).status).toBe(400);
  });
});

describe('isolamento e papéis', () => {
  it('venda e produto de outra unidade não existem para quem está fora dela', async () => {
    const venda = await vender(diretora);
    expect((await outraUnidade.get(`/api/vendas/${venda.id}`)).status).toBe(404);
    expect((await receber(outraUnidade, venda.id, 100)).status).toBe(404);
    expect((await cancelar(outraUnidade, venda.id, { motivo: 'desistencia' })).status).toBe(404);
    expect((await outraUnidade.get(`/api/produtos/${batom.id}`)).status).toBe(404);
    expect((await outraUnidade.patch(`/api/produtos/${batom.id}`, { precoEmCentavos: 1 })).status).toBe(404);
    // Vender para uma cliente de outra unidade: a cliente não existe ali.
    expect(
      (await outraUnidade.post('/api/vendas', { clienteId: ana.id, data: hoje, itens: [item(batom)] })).status,
    ).toBe(404);
    expect((await outraUnidade.get(`/api/vendas?clienteId=${ana.id}`)).json<Pagina<Venda>>().total).toBe(0);
  });

  it('administradora registra vendas e produtos; consultora não enxerga; sem token, 401', async () => {
    const administradora = new Cliente(app, novoContexto('administrador', diretora.contexto.unidadeId, 'Adm Teste'));
    const venda = await vender(administradora);
    expect(venda.registradaPorNome).toBe('Adm Teste');
    expect((await receber(administradora, venda.id, 100)).status).toBe(201);
    expect((await administradora.get('/api/produtos')).status).toBe(200);

    const consultora = new Cliente(app, novoContexto('consultora', diretora.contexto.unidadeId));
    expect((await consultora.get('/api/vendas')).status).toBe(403);
    expect((await consultora.get(`/api/vendas/${venda.id}`)).status).toBe(403);
    expect((await consultora.get(`/api/vendas/resumo?mes=${mesDoDia(hoje)}`)).status).toBe(403);
    expect((await consultora.post('/api/vendas', { clienteId: ana.id, data: hoje, itens: [item(batom)] })).status).toBe(
      403,
    );
    expect((await receber(consultora, venda.id, 100)).status).toBe(403);
    expect((await cancelar(consultora, venda.id, { motivo: 'desistencia' })).status).toBe(403);
    expect((await consultora.get('/api/produtos')).status).toBe(403);
    expect((await consultora.post('/api/produtos', { nome: 'Tentativa', precoEmCentavos: 1 })).status).toBe(403);

    expect((await app.inject({ method: 'GET', url: '/api/vendas' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/produtos' })).statusCode).toBe(401);
  });
});
