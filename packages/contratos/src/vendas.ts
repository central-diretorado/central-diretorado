/**
 * Contrato das VENDAS (tela 05, segunda parte): catálogo de produtos da unidade, vendas às clientes, recebimentos e
 * indicadores. Regras e decisões: docs/servicos/execucao.md#vendas e docs/adr/0031-vendas-com-catalogo-e-recebimentos.md.
 *
 * - Valores em CENTAVOS (inteiros): nada de ponto flutuante em dinheiro. A web lê e mostra em reais
 *   (`lerReaisDigitados` e `formatarReais`, em formatos.ts).
 * - Receita não é ponto: os indicadores das vendas são em reais e nunca somam com os pontos oficiais das Metas
 *   (critério da tela 05).
 * - A venda não é editada. Para corrigir, cancela-se com um motivo da lista e registra-se de novo; a nova guarda o ID
 *   da cancelada. Venda cancelada não entra em nenhum indicador.
 * - Recebimento tem data e valor; o total recebido nunca passa do total da venda. Lançado por engano, é removido (a
 *   linha fica, marcada). Na devolução e na desistência, o que já foi recebido vira um ESTORNO, com data e valor: o
 *   histórico mostra que o dinheiro entrou e saiu.
 * - A venda não tem campo de texto livre (LGPD, D5).
 */
import { z } from './zod.js';
import { idSchema, ordenacaoQuerySchema, paginacaoQuerySchema } from './comum.js';
import { mesSchema } from './metas.js';

/** Teto de um valor (preço, custo, recebimento): R$ 1.000.000,00. Pega erro de digitação e evita estouro. */
export const VALOR_MAXIMO_EM_CENTAVOS = 100_000_000;
export const QUANTIDADE_MAXIMA_POR_ITEM = 999;
export const ITENS_MAXIMOS_POR_VENDA = 50;
export const TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO = 120;
/** Primeiro dia aceito numa venda ou recebimento (pega erro de digitação no ano, como 0202). */
export const PRIMEIRO_DIA_DA_VENDA = '2000-01-01';

/** Valor em centavos, de zero ao teto. */
export const centavosSchema = z
  .number({ error: 'Informe o valor.' })
  .int('Use um valor em centavos inteiros.')
  .min(0, 'O valor não pode ser negativo.')
  .max(VALOR_MAXIMO_EM_CENTAVOS, 'Valor acima do limite de R$ 1.000.000,00.');

const diaDaVendaSchema = z.iso
  .date('Data inválida.')
  .refine((dia) => dia >= PRIMEIRO_DIA_DA_VENDA, 'Use uma data a partir de 2000.');

// ------------------------------------------------------------------------------------------------ produtos

/** Nome do produto: uma linha, sem caracteres de controle. Não é dado pessoal. */
const nomeDoProdutoSchema = z
  .string()
  .trim()
  .min(2, 'Informe o nome do produto.')
  .max(TAMANHO_MAXIMO_DO_NOME_DO_PRODUTO)
  .regex(/^[^\p{Cc}]+$/u, 'Use só uma linha, sem quebras.');

const camposDoProduto = {
  nome: nomeDoProdutoSchema,
  /** Preço de venda sugerido. A venda copia e pode mudar na hora. */
  precoEmCentavos: centavosSchema,
  /** Quanto o produto custa para a unidade. Opcional: sem ele, a venda não calcula o lucro. */
  custoEmCentavos: centavosSchema.nullable().optional(),
};

export const criarProdutoSchema = z.strictObject(camposDoProduto);
export type CriarProduto = z.input<typeof criarProdutoSchema>;
export type CriarProdutoValidado = z.output<typeof criarProdutoSchema>;

/** Mudar o preço ou o custo no catálogo não altera as vendas já registradas: cada item guarda o seu. */
export const atualizarProdutoSchema = z
  .strictObject(camposDoProduto)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarProduto = z.input<typeof atualizarProdutoSchema>;
export type AtualizarProdutoValidado = z.output<typeof atualizarProdutoSchema>;

/** Colunas que o catálogo ordena. */
export const COLUNAS_ORDENAVEIS_DE_PRODUTOS = ['nome', 'precoEmCentavos'] as const;

export const listarProdutosQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DE_PRODUTOS).shape,
  busca: z.string().trim().max(100).optional(),
  situacao: z.enum(['ativos', 'arquivados', 'todos']).default('ativos'),
});
export type ListarProdutosQuery = z.input<typeof listarProdutosQuerySchema>;
export type ListarProdutosQueryValidada = z.output<typeof listarProdutosQuerySchema>;

export const produtoSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  precoEmCentavos: z.number().int(),
  custoEmCentavos: z.number().int().nullable(),
  arquivadoEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Produto = z.infer<typeof produtoSchema>;

// -------------------------------------------------------------------------------------------------- vendas

/** Motivo do cancelamento (lista fechada). */
export const MOTIVOS_DE_CANCELAMENTO = ['erro_de_lancamento', 'devolucao', 'desistencia'] as const;
export type MotivoDeCancelamento = (typeof MOTIVOS_DE_CANCELAMENTO)[number];
export const ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO: Readonly<Record<MotivoDeCancelamento, string>> = {
  erro_de_lancamento: 'Erro de lançamento',
  devolucao: 'Devolução',
  desistencia: 'Desistência',
};

/**
 * Motivos em que o dinheiro já recebido volta para a cliente e vira estorno. No erro de lançamento, o recebimento
 * também foi um engano: ele é removido antes de cancelar.
 */
export const MOTIVOS_COM_ESTORNO: readonly MotivoDeCancelamento[] = ['devolucao', 'desistencia'];

/** Situação calculada da venda (não é gravada). */
export const SITUACOES_DA_VENDA = ['a_receber', 'recebida', 'cancelada'] as const;
export type SituacaoDaVenda = (typeof SITUACOES_DA_VENDA)[number];
export const ROTULOS_DAS_SITUACOES_DA_VENDA: Readonly<Record<SituacaoDaVenda, string>> = {
  a_receber: 'A receber',
  recebida: 'Recebida',
  cancelada: 'Cancelada',
};

/** Movimento de dinheiro de uma venda. O estorno só nasce no cancelamento por devolução ou desistência. */
export const TIPOS_DE_MOVIMENTO = ['recebimento', 'estorno'] as const;
export type TipoDeMovimento = (typeof TIPOS_DE_MOVIMENTO)[number];
export const ROTULOS_DOS_TIPOS_DE_MOVIMENTO: Readonly<Record<TipoDeMovimento, string>> = {
  recebimento: 'Recebimento',
  estorno: 'Estorno',
};

/** Item na entrada: o produto do catálogo, a quantidade e os valores da hora (o nome vem do catálogo). */
export const itemDaVendaEntradaSchema = z.strictObject({
  produtoId: idSchema,
  quantidade: z
    .number({ error: 'Informe a quantidade.' })
    .int('Use uma quantidade inteira.')
    .min(1, 'A quantidade mínima é 1.')
    .max(QUANTIDADE_MAXIMA_POR_ITEM, `A quantidade máxima é ${QUANTIDADE_MAXIMA_POR_ITEM}.`),
  precoUnitarioEmCentavos: centavosSchema,
  /** `null` = custo desconhecido: o lucro da venda fica sem cálculo. */
  custoUnitarioEmCentavos: centavosSchema.nullable(),
});
export type ItemDaVendaEntrada = z.input<typeof itemDaVendaEntradaSchema>;

export const criarVendaSchema = z.strictObject({
  clienteId: idSchema,
  /** Dia da compra (o pós-venda 2+2+2 conta a partir dele). Nunca no futuro. */
  data: diaDaVendaSchema,
  itens: z
    .array(itemDaVendaEntradaSchema)
    .min(1, 'Inclua ao menos um item.')
    .max(ITENS_MAXIMOS_POR_VENDA, `Uma venda tem no máximo ${ITENS_MAXIMOS_POR_VENDA} itens.`),
  /** Venda cancelada que esta substitui ("Registrar de novo"). */
  substituiVendaId: idSchema.optional(),
});
export type CriarVenda = z.input<typeof criarVendaSchema>;
export type CriarVendaValidada = z.output<typeof criarVendaSchema>;

export const FILTROS_DE_SITUACAO_DA_VENDA = ['todas', 'a_receber', 'recebidas', 'canceladas'] as const;

/** Colunas que a lista de vendas ordena (o dia da compra). */
export const COLUNAS_ORDENAVEIS_DE_VENDAS = ['data'] as const;

export const listarVendasQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DE_VENDAS).shape,
  /** Vendas com a data da compra neste mês (AAAA-MM). Sem mês, todas. */
  mes: mesSchema.optional(),
  clienteId: idSchema.optional(),
  situacao: z.enum(FILTROS_DE_SITUACAO_DA_VENDA).default('todas'),
});
export type ListarVendasQuery = z.input<typeof listarVendasQuerySchema>;
export type ListarVendasQueryValidada = z.output<typeof listarVendasQuerySchema>;

export const registrarRecebimentoSchema = z.strictObject({
  data: diaDaVendaSchema,
  valorEmCentavos: centavosSchema.refine((valor) => valor > 0, 'Informe um valor maior que zero.'),
});
export type RegistrarRecebimento = z.input<typeof registrarRecebimentoSchema>;
export type RegistrarRecebimentoValidado = z.output<typeof registrarRecebimentoSchema>;

export const cancelarVendaSchema = z.strictObject({
  motivo: z.enum(MOTIVOS_DE_CANCELAMENTO, {
    error: (problema) => (problema.input === undefined ? 'Escolha o motivo.' : 'Motivo inválido.'),
  }),
  /** Dia em que o dinheiro voltou para a cliente. Obrigatório na devolução e na desistência com valor recebido. */
  dataDoEstorno: diaDaVendaSchema.optional(),
});
export type CancelarVenda = z.input<typeof cancelarVendaSchema>;
export type CancelarVendaValidada = z.output<typeof cancelarVendaSchema>;

export const resumoDasVendasQuerySchema = z.strictObject({ mes: mesSchema });
export type ResumoDasVendasQuery = z.input<typeof resumoDasVendasQuerySchema>;

export const itemDaVendaSchema = z.object({
  id: z.uuid(),
  produtoId: z.uuid(),
  /** Nome do produto na hora da venda: renomear o catálogo não muda a venda. */
  nomeDoProduto: z.string(),
  quantidade: z.number().int(),
  precoUnitarioEmCentavos: z.number().int(),
  custoUnitarioEmCentavos: z.number().int().nullable(),
  totalEmCentavos: z.number().int(),
});
export type ItemDaVenda = z.infer<typeof itemDaVendaSchema>;

export const movimentoDaVendaSchema = z.object({
  id: z.uuid(),
  tipo: z.enum(TIPOS_DE_MOVIMENTO),
  data: z.string(),
  valorEmCentavos: z.number().int(),
  registradoEm: z.string(),
  registradoPorNome: z.string(),
  /** Recebimento lançado por engano e removido: continua no histórico, mas não conta. */
  removidoEm: z.string().nullable(),
  removidoPorNome: z.string().nullable(),
});
export type MovimentoDaVenda = z.infer<typeof movimentoDaVendaSchema>;

export const cancelamentoDaVendaSchema = z.object({
  motivo: z.enum(MOTIVOS_DE_CANCELAMENTO),
  canceladaEm: z.string(),
  canceladaPorNome: z.string(),
});

export const vendaSchema = z.object({
  id: z.uuid(),
  clienteId: z.uuid(),
  nomeDaCliente: z.string(),
  data: z.string(),
  itens: z.array(itemDaVendaSchema),
  totalEmCentavos: z.number().int(),
  /** Soma dos custos; `null` se algum item está sem custo. */
  custoEmCentavos: z.number().int().nullable(),
  /** Recebido menos estornado, sem os recebimentos removidos. */
  recebidoEmCentavos: z.number().int(),
  /** Quanto falta receber (zero na cancelada). */
  saldoEmCentavos: z.number().int(),
  situacao: z.enum(SITUACOES_DA_VENDA),
  movimentos: z.array(movimentoDaVendaSchema),
  cancelamento: cancelamentoDaVendaSchema.nullable(),
  substituiVendaId: z.uuid().nullable(),
  substituidaPorVendaId: z.uuid().nullable(),
  registradaPorNome: z.string(),
  criadoEm: z.string(),
});
export type Venda = z.infer<typeof vendaSchema>;

/**
 * Indicadores das vendas de um mês, em reais (centavos). Sem as vendas canceladas. Não são pontos: os pontos
 * oficiais ficam nas Metas.
 */
export const resumoDasVendasSchema = z.object({
  mes: z.string(),
  quantidadeDeVendas: z.number().int(),
  clientesAtendidas: z.number().int(),
  /** Soma dos itens das vendas com a data da compra no mês. */
  vendidoEmCentavos: z.number().int(),
  /** Soma dos custos conhecidos dessas vendas. */
  custoEmCentavos: z.number().int(),
  /** Itens sem custo nessas vendas. Com algum, o lucro não é calculado. */
  itensSemCusto: z.number().int(),
  /** Vendido menos custo; `null` se há item sem custo. */
  lucroBrutoEmCentavos: z.number().int().nullable(),
  /** Recebimentos com data no mês, de qualquer venda não cancelada. */
  recebidoNoMesEmCentavos: z.number().int(),
  /** Tudo o que falta receber hoje, de qualquer mês. */
  aReceberEmCentavos: z.number().int(),
});
export type ResumoDasVendas = z.infer<typeof resumoDasVendasSchema>;

/** Valor de um item: quantidade x preço. */
export function totalDoItem(item: Pick<ItemDaVendaEntrada, 'quantidade' | 'precoUnitarioEmCentavos'>): number {
  return item.quantidade * item.precoUnitarioEmCentavos;
}
