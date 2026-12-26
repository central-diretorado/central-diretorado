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
 */
export const ASSUNTOS_POR_SERVICO = {
  identidade: ['conta_de_acesso', 'registro_de_acesso'],
  equipe: ['cadastro_de_consultora', 'reativacao', 'cadastro_de_potencial', 'contatos_de_potencial'],
  execucao: ['tarefas', 'compromissos', 'ficha_da_cliente', 'consentimentos_de_ofertas', 'vendas'],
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

// ---------------------------------------------------------------- declaração completa

/**
 * O que a declaração completa (art. 19, II) diz de cada assunto. Os textos seguem o inventário e a retenção do
 * `docs/seguranca/lgpd.md`: dado novo de pessoa entra lá e aqui.
 *
 * SITUAÇÃO: aguardando leitura do responsável pelo projeto e do advogado, junto com o aviso de privacidade
 * (`docs/requisitos/pendencias.md` → LGPD). Vale para estes textos, o do histórico, o do compartilhamento e o que fica
 * por obrigação legal.
 */
export interface DeclaracaoDoAssunto {
  titulo: string;
  dados: string;
  origem: string;
  finalidade: string;
  baseLegal: string;
  prazo: string;
}

const PRAZO_DA_CONSULTORA = 'Enquanto estiver na unidade. 12 meses depois da saída, a identificação é apagada.';

export const DECLARACAO_DOS_ASSUNTOS: Readonly<Record<AssuntoDaExportacao, DeclaracaoDoAssunto>> = {
  conta_de_acesso: {
    titulo: 'Conta de acesso',
    dados: 'Nome, e-mail e a senha cifrada (a senha em si não é guardada).',
    origem: 'Informados por você no cadastro por convite.',
    finalidade: 'Dar acesso ao sistema com segurança.',
    baseLegal: 'Legítimo interesse (acesso seguro).',
    prazo: '12 meses depois de sair da última unidade.',
  },
  registro_de_acesso: {
    titulo: 'Registro de acesso',
    dados: 'IP, navegador, data e hora de cada sessão.',
    origem: 'Gerados pelo sistema quando você entra.',
    finalidade: 'Segurança e registro de acesso exigido por lei.',
    baseLegal: 'Obrigação legal (Marco Civil da Internet, art. 15).',
    prazo: 'No mínimo 6 meses.',
  },
  cadastro_de_consultora: {
    titulo: 'Cadastro de consultora',
    dados: 'Nome, código Mary Kay, telefone, e-mail, data de início, iniciadora, status oficial e observações.',
    origem: 'Informados por você ou registrados pela unidade. O status oficial é o que consta na Mary Kay.',
    finalidade: 'Acompanhar e apoiar a equipe da unidade.',
    baseLegal: 'Legítimo interesse.',
    prazo: PRAZO_DA_CONSULTORA,
  },
  reativacao: {
    titulo: 'Reativação',
    dados: 'Etapa, próxima ação, observações, contatos, resultado e motivo do encerramento.',
    origem: 'Registrados pela unidade durante o acompanhamento.',
    finalidade: 'Apoiar a sua volta às atividades.',
    baseLegal: 'Legítimo interesse.',
    prazo: PRAZO_DA_CONSULTORA,
  },
  cadastro_de_potencial: {
    titulo: 'Cadastro como potencial',
    dados:
      'Nome, telefone, e-mail, etapa, próxima ação, retorno, iniciadora, observações e a confirmação de 18 anos ou mais.',
    origem: 'Informados por você à unidade ou por quem indicou você.',
    finalidade: 'Recrutamento.',
    baseLegal: 'Legítimo interesse.',
    prazo:
      '12 meses sem contato, ou na hora, se você pedir. Se você virou consultora, o mesmo prazo do cadastro de consultora.',
  },
  contatos_de_potencial: {
    titulo: 'Contatos como potencial',
    dados: 'Data, canal, resposta e interesse de cada contato.',
    origem: 'Registrados pela unidade.',
    finalidade: 'Recrutamento.',
    baseLegal: 'Legítimo interesse.',
    prazo: 'O mesmo do cadastro como potencial.',
  },
  tarefas: {
    titulo: 'Tarefas',
    dados:
      'Título, descrição, prazo e resultado das tarefas ligadas a você ou de que você é responsável, e os passo a passo (roteiros) aplicados a você.',
    origem: 'Registradas pela unidade.',
    finalidade: 'Organizar o trabalho de quem dirige a unidade.',
    baseLegal: 'Legítimo interesse.',
    prazo: 'O mesmo do seu cadastro.',
  },
  compromissos: {
    titulo: 'Compromissos da agenda',
    dados: 'Título, data, horário, local e descrição dos compromissos ligados a você.',
    origem: 'Registrados pela unidade.',
    finalidade: 'Organizar o trabalho de quem dirige a unidade.',
    baseLegal: 'Legítimo interesse.',
    prazo: 'O mesmo do seu cadastro.',
  },
  ficha_da_cliente: {
    titulo: 'Ficha de cliente',
    dados:
      'Nome, telefone, e-mail, tipo de pele, necessidades da pele, produtos de interesse, canal preferido e a confirmação de 18 anos ou mais.',
    origem: 'Informados por você à sua consultora.',
    finalidade: 'Atendimento, venda e pós-venda.',
    baseLegal: 'Execução de contrato e legítimo interesse.',
    prazo: '24 meses depois da última compra. Depois, a identificação é apagada.',
  },
  consentimentos_de_ofertas: {
    titulo: 'Consentimento de ofertas',
    dados: 'Cada aceite e cada pedido para parar: data, canal, texto aceito e quando foi registrado.',
    origem: 'Informados por você à sua consultora.',
    finalidade: 'Enviar ofertas só a quem aceitou e provar o aceite.',
    baseLegal: 'Consentimento (art. 7º, I), que você pode revogar quando quiser.',
    prazo: 'Enquanto a ficha existir.',
  },
  vendas: {
    titulo: 'Vendas',
    dados: 'Itens, valores, recebimentos e situação de cada compra.',
    origem: 'Registradas pela sua consultora.',
    finalidade: 'Registrar a venda e o recebimento.',
    baseLegal: 'Execução de contrato (art. 7º, V).',
    prazo: '24 meses depois da última compra, a identificação sai. Os valores ficam, sem identificar você.',
  },
  registros_de_curso: {
    titulo: 'Cursos da Universidade MK',
    dados: 'Status, data de conclusão e observações de cada curso.',
    origem: 'Registrados pela unidade.',
    finalidade: 'Acompanhar a sua formação.',
    baseLegal: 'Legítimo interesse.',
    prazo: PRAZO_DA_CONSULTORA,
  },
  planos_individuais: {
    titulo: 'Planos individuais',
    dados: 'Objetivo, prazo, observações e o que você assistiu e executou em cada etapa.',
    origem: 'Registrados pela unidade.',
    finalidade: 'Acompanhar a sua formação.',
    baseLegal: 'Legítimo interesse.',
    prazo: PRAZO_DA_CONSULTORA,
  },
};

/** Vale para todos os assuntos: o histórico guarda cópias dos dados e segue o prazo do registro. */
export const DECLARACAO_DO_HISTORICO =
  'Cada registro tem um histórico de alterações, com a cópia dos dados antes e depois e o papel de quem alterou, sem o nome. Ele segue o prazo do registro.';

/** Quem vê e com quem os dados são compartilhados (igual ao aviso de privacidade). */
export const DECLARACAO_DO_COMPARTILHAMENTO =
  'Só quem dirige a unidade e as pessoas com acesso a ela, conforme o papel de cada uma. Outras unidades não veem. A empresa que opera o sistema e os provedores de hospedagem, e-mail e backup tratam os dados só em nome da unidade, com sigilo em contrato. A unidade não vende os dados nem os passa a ninguém para propaganda.';

/** O que fica mesmo depois de um pedido de eliminação, por obrigação legal. A resposta à titular informa isso. */
export const RETIDOS_POR_OBRIGACAO_LEGAL: readonly { dado: string; prazo: string; motivo: string }[] = [
  {
    dado: 'Registro de acesso (IP, data e hora), ligado só ao ID da conta',
    prazo: 'No mínimo 6 meses',
    motivo: 'Marco Civil da Internet, art. 15',
  },
  {
    dado: 'Registro do pedido (protocolo, tipo, datas e resposta), sem os seus dados',
    prazo: '5 anos',
    motivo: 'Prova de que o pedido foi atendido',
  },
  {
    dado: 'Registro de incidentes de segurança, se algum envolver os seus dados',
    prazo: '5 anos',
    motivo: 'Res. CD/ANPD nº 15/2024',
  },
];
