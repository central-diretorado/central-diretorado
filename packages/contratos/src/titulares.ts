/**
 * Pedidos de titulares (LGPD, art. 18): exportação e eliminação dos dados de uma pessoa em todos os serviços.
 * Decisão: docs/adr/0032-pedidos-de-titulares.md. A anonimização segue o ADR 0029.
 *
 * - Só o papel diretora registra pedidos e gera a exportação (`titular:registrar` e `titular:ler`).
 * - A pessoa é identificada só por IDs: os cadastros dela (consultora, potencial, cliente) e a conta de acesso. A
 *   mesma pessoa pode ter mais de um, como o potencial que virou consultora; o pedido leva todos os que a diretora
 *   escolher.
 * - O pedido não guarda nome, contato nem texto livre: só os IDs, o tipo, as datas e quantos registros cada serviço
 *   tratou. O protocolo vai na resposta à titular e prova o atendimento.
 * - A exportação é montada na web a partir da parte de cada serviço. O servidor não guarda cópia.
 */
import { idSchema } from './comum.js';
import { z } from './zod.js';

/** Serviços que guardam dado de titular e respondem à exportação e à eliminação. */
export const SERVICOS_COM_DADOS_DE_TITULAR = ['identidade', 'equipe', 'execucao', 'desenvolvimento'] as const;
export type ServicoComDadosDeTitular = (typeof SERVICOS_COM_DADOS_DE_TITULAR)[number];

/**
 * Os cadastros e a conta de uma pessoa, só pelos IDs. Ao menos um vem preenchido. Um ID de outra unidade não acha
 * nada: cada serviço lê e altera só dentro da unidade do pedido.
 */
export const pessoaSchema = z
  .strictObject({
    consultoraId: idSchema.optional(),
    potencialId: idSchema.optional(),
    clienteId: idSchema.optional(),
    /** Conta de acesso (login), se a pessoa tiver uma nesta unidade. */
    contaId: idSchema.optional(),
  })
  .refine(
    (pessoa) => Object.values(pessoa).some((id) => id !== undefined),
    'Escolha ao menos um cadastro ou a conta da pessoa.',
  );
export type Pessoa = z.input<typeof pessoaSchema>;

/** A mesma pessoa nos eventos e nas respostas: os IDs ausentes viram `null`. */
export const pessoaNoRegistroSchema = z.object({
  consultoraId: z.uuid().nullable(),
  potencialId: z.uuid().nullable(),
  clienteId: z.uuid().nullable(),
  contaId: z.uuid().nullable(),
});
export type PessoaNoRegistro = z.infer<typeof pessoaNoRegistroSchema>;

/**
 * - acesso: confirmação, declaração completa e cópia dos dados (art. 18, I, II e V);
 * - eliminacao: eliminação a pedido (art. 18, VI);
 * - oposicao: oposição ao legítimo interesse que a diretora aceitou (art. 18, § 2º). Tem o mesmo efeito da eliminação.
 */
export const TIPOS_DE_PEDIDO = ['acesso', 'eliminacao', 'oposicao'] as const;
export type TipoDePedido = (typeof TIPOS_DE_PEDIDO)[number];
export const ROTULOS_DOS_TIPOS_DE_PEDIDO: Readonly<Record<TipoDePedido, string>> = {
  acesso: 'Acesso e cópia dos dados',
  eliminacao: 'Eliminação dos dados',
  oposicao: 'Oposição aceita',
};

/** Tipos de pedido que apagam ou anonimizam os dados. */
export const TIPOS_DE_PEDIDO_QUE_ELIMINAM: readonly TipoDePedido[] = ['eliminacao', 'oposicao'];

/** Prazo da declaração completa (art. 19, II), sem o prazo em dobro do pequeno porte (decisão D8). */
export const PRAZO_DO_PEDIDO_EM_DIAS = 15;
/** Com quantos dias para o fim do prazo o pedido aparece no painel. */
export const AVISO_DO_PRAZO_EM_DIAS = 3;

/**
 * Protocolo do pedido, gerado pelo servidor: a data do registro (AAAAMMDD) e 6 caracteres sem os que se confundem
 * (0/O, 1/I).
 */
export const protocoloSchema = z.string().regex(/^\d{8}-[A-HJ-NP-Z2-9]{6}$/, 'Protocolo inválido.');

export const registrarPedidoDeTitularSchema = z.strictObject({
  tipo: z.enum(TIPOS_DE_PEDIDO, {
    error: (problema) => (problema.input === undefined ? 'Escolha o tipo do pedido.' : 'Tipo de pedido inválido.'),
  }),
  pessoa: pessoaSchema,
  /** A diretora confirmou que quem pediu é a titular, pelo contato que já está no cadastro. */
  identidadeConfirmada: z.literal(true, {
    error: 'Confirme que quem pediu é a titular, pelo contato que já está no cadastro.',
  }),
});
export type RegistrarPedidoDeTitular = z.input<typeof registrarPedidoDeTitularSchema>;
export type RegistrarPedidoDeTitularValidado = z.output<typeof registrarPedidoDeTitularSchema>;

/** A diretora informa o dia em que enviou a resposta à titular. Não pode ser antes do pedido nem no futuro. */
export const registrarRespostaDoPedidoSchema = z.strictObject({
  respondidoEm: z.iso.date('Data inválida.'),
});
export type RegistrarRespostaDoPedido = z.input<typeof registrarRespostaDoPedidoSchema>;

/**
 * - em_andamento: eliminação ainda sendo feita pelos serviços;
 * - pronto: dados prontos para a resposta (acesso) ou eliminados em todos os serviços;
 * - respondido: a diretora registrou o envio da resposta.
 */
export const SITUACOES_DO_PEDIDO = ['em_andamento', 'pronto', 'respondido'] as const;
export type SituacaoDoPedido = (typeof SITUACOES_DO_PEDIDO)[number];

/** O que um serviço fez num pedido de eliminação. */
export const andamentoNoServicoSchema = z.object({
  servico: z.enum(SERVICOS_COM_DADOS_DE_TITULAR),
  concluidoEm: z.string().nullable(),
  anonimizados: z.number().int().nonnegative(),
  apagados: z.number().int().nonnegative(),
});
export type AndamentoNoServico = z.infer<typeof andamentoNoServicoSchema>;

export const pedidoDeTitularSchema = z.object({
  id: z.uuid(),
  protocolo: protocoloSchema,
  tipo: z.enum(TIPOS_DE_PEDIDO),
  pessoa: pessoaNoRegistroSchema,
  situacao: z.enum(SITUACOES_DO_PEDIDO),
  recebidoEm: z.string(),
  /** Último dia para a resposta (AAAA-MM-DD). */
  prazoEm: z.string(),
  registradoPor: z.uuid(),
  /** Só nos pedidos que eliminam: um item por serviço. */
  andamento: z.array(andamentoNoServicoSchema),
  respondidoEm: z.string().nullable(),
  respondidoPor: z.uuid().nullable(),
});
export type PedidoDeTitular = z.infer<typeof pedidoDeTitularSchema>;

// ---------------------------------------------------------------- exportação

/**
 * Assuntos da exportação. Cada um vira uma seção da declaração completa, com origem, finalidade, base legal, prazo e
 * compartilhamento.
 */
export const ASSUNTOS_DA_EXPORTACAO = [
  'conta_de_acesso',
  'registro_de_acesso',
  'cadastro_de_consultora',
  'reativacao',
  'cadastro_de_potencial',
  'contatos_de_potencial',
  'tarefas',
  'compromissos',
  'ficha_da_cliente',
  'consentimentos_de_ofertas',
  'vendas',
  'registros_de_curso',
  'planos_individuais',
] as const;
export type AssuntoDaExportacao = (typeof ASSUNTOS_DA_EXPORTACAO)[number];

/**
 * Assuntos que cada serviço exporta, na ordem da declaração. Cada serviço devolve todas as suas seções, mesmo
 * vazias, para a declaração dizer "nenhum registro" em vez de omitir o assunto.
 * - identidade: entra com a rota protegida da identidade (PR 5 do ADR 0032);
 * - vendas: entra na execução junto com as vendas (tela 05).
 */
export const ASSUNTOS_POR_SERVICO = {
  identidade: [],
  equipe: ['cadastro_de_consultora', 'reativacao', 'cadastro_de_potencial', 'contatos_de_potencial'],
  execucao: ['tarefas', 'compromissos', 'ficha_da_cliente', 'consentimentos_de_ofertas'],
  desenvolvimento: ['registros_de_curso', 'planos_individuais'],
} as const satisfies Record<ServicoComDadosDeTitular, readonly AssuntoDaExportacao[]>;

/** Consulta da exportação: os mesmos IDs da pessoa. Cada serviço responde com o que é dele. */
export const exportarDadosDoTitularQuerySchema = pessoaSchema;
export type ExportarDadosDoTitularQuery = z.input<typeof exportarDadosDoTitularQuerySchema>;
export type ExportarDadosDoTitularQueryValidada = z.output<typeof exportarDadosDoTitularQuerySchema>;

/** Uma linha do histórico de alterações de um registro exportado, com o conteúdo copiado. */
export const alteracaoExportadaSchema = z.object({
  operacao: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  ocorridoEm: z.string(),
  /**
   * Papel de quem alterou, no momento da alteração (diretora, administradora, consultora). O nome não vai: é de outra
   * pessoa e não precisa chegar à titular. `null` no histórico gravado antes de o papel existir.
   */
  autorPapel: z.string().nullable(),
  dadosAnteriores: z.json().nullable(),
  dadosNovos: z.json().nullable(),
});
export type AlteracaoExportada = z.infer<typeof alteracaoExportadaSchema>;

export const registroExportadoSchema = z.object({
  id: z.uuid(),
  /** Os campos do registro, com os nomes da API (camelCase). */
  dados: z.record(z.string(), z.json()),
  historico: z.array(alteracaoExportadaSchema),
});
export type RegistroExportado = z.infer<typeof registroExportadoSchema>;

export const secaoExportadaSchema = z.object({
  assunto: z.enum(ASSUNTOS_DA_EXPORTACAO),
  registros: z.array(registroExportadoSchema),
});
export type SecaoExportada = z.infer<typeof secaoExportadaSchema>;

/** Resposta de `GET /api/titulares/<serviço>/dados` (um prefixo por serviço no gateway). */
export const exportacaoDoServicoSchema = z.object({
  servico: z.enum(SERVICOS_COM_DADOS_DE_TITULAR),
  geradoEm: z.string(),
  secoes: z.array(secaoExportadaSchema),
});
export type ExportacaoDoServico = z.infer<typeof exportacaoDoServicoSchema>;

/** Texto fixo que substitui o nome de quem registrou ou alterou algo, depois que a conta dessa pessoa foi apagada. */
export const AUTOR_DE_CONTA_REMOVIDA = 'Conta removida';
