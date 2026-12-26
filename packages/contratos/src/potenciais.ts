/**
 * Contrato dos POTENCIAIS: o funil de novas consultoras (tela 03 da especificação).
 * Regras e decisões: docs/servicos/equipe.md#potenciais.
 *
 * - "Início" só é alcançado pela CONVERSÃO (rota própria), que cria ou vincula a consultora na mesma
 *   transação. Assim nunca existe potencial em "início" sem consultora; o banco também garante isso.
 * - Contatos (interações) são somente acréscimo: o histórico do funil não é reescrito.
 * - Objetos de entrada são estritos: campo desconhecido é recusado (ex.: `etapa: 'inicio'` no PATCH,
 *   `consultoraId` no cadastro).
 */
import { z } from './zod.js';
import { idSchema, idsQuerySchema, ordenacaoQuerySchema, paginacaoQuerySchema } from './comum.js';
import {
  codigoMkSchema,
  consultoraSchema,
  dataOpcionalSchema,
  emailOpcionalSchema,
  telefoneOpcionalSchema,
  textoOpcional,
} from './consultoras.js';

/** Etapas do funil, na ordem da especificação. */
export const ETAPAS_DO_POTENCIAL = [
  'novo_contato',
  'abordado',
  'interessado',
  'apresentacao',
  'follow_up',
  'inicio',
  'arquivado',
] as const;
export type EtapaDoPotencial = (typeof ETAPAS_DO_POTENCIAL)[number];

export const ROTULOS_DAS_ETAPAS: Readonly<Record<EtapaDoPotencial, string>> = {
  novo_contato: 'Novo contato',
  abordado: 'Abordado',
  interessado: 'Interessado',
  apresentacao: 'Apresentação',
  follow_up: 'Follow-up',
  inicio: 'Início',
  arquivado: 'Arquivado',
};

/** Etapas em andamento: aparecem na lista padrão e contam para "retorno atrasado". */
export const ETAPAS_EM_ANDAMENTO = ['novo_contato', 'abordado', 'interessado', 'apresentacao', 'follow_up'] as const;

/** Etapas que a pessoa escolhe ao editar ou ao registrar contato. "Início" só pela conversão. */
export const ETAPAS_EDITAVEIS = [...ETAPAS_EM_ANDAMENTO, 'arquivado'] as const;

export const CANAIS_DE_CONTATO = ['whatsapp', 'telefone', 'presencial', 'redes_sociais', 'email', 'outro'] as const;
export type CanalDeContato = (typeof CANAIS_DE_CONTATO)[number];
export const ROTULOS_DOS_CANAIS: Readonly<Record<CanalDeContato, string>> = {
  whatsapp: 'WhatsApp',
  telefone: 'Telefone',
  presencial: 'Presencial',
  redes_sociais: 'Redes sociais',
  email: 'E-mail',
  outro: 'Outro',
};

export const NIVEIS_DE_INTERESSE = ['alto', 'medio', 'baixo', 'nenhum'] as const;
export type NivelDeInteresse = (typeof NIVEIS_DE_INTERESSE)[number];
export const ROTULOS_DOS_INTERESSES: Readonly<Record<NivelDeInteresse, string>> = {
  alto: 'Alto',
  medio: 'Médio',
  baixo: 'Baixo',
  nenhum: 'Nenhum',
};

/**
 * Metas internas mostradas no funil (valores do PDF: 10 contatos por dia, 10 inícios por mês).
 * Provisórias: passam a ser configuráveis com o módulo de metas.
 */
export const METAS_PROVISORIAS_DO_FUNIL = { contatosPorDia: 10, iniciosPorMes: 10 } as const;

const etapaEditavelSchema = z.enum(ETAPAS_EDITAVEIS, { error: 'Etapa inválida.' });

const camposDoPotencial = {
  nome: z.string().trim().min(2, 'Informe o nome.').max(120),
  telefone: telefoneOpcionalSchema,
  email: emailOpcionalSchema,
  /** Consultora da unidade que trouxe o potencial. Vira a iniciadora na conversão. */
  iniciadoraId: idSchema.nullable().optional(),
  proximaAcao: textoOpcional(200),
  proximoContatoEm: dataOpcionalSchema,
  observacoes: textoOpcional(2000),
};

export const criarPotencialSchema = z.strictObject({
  ...camposDoPotencial,
  etapa: z.enum(ETAPAS_EM_ANDAMENTO, { error: 'Etapa inválida.' }).default('novo_contato'),
  /**
   * Confirmação de que a pessoa tem 18 anos ou mais (LGPD: menores não entram no sistema). Não se pede a data de
   * nascimento: o serviço guarda só a confirmação, com a data e quem confirmou (do token, nunca do corpo).
   * Só no cadastro: a edição não aceita o campo.
   */
  maioridadeConfirmada: z.literal(true, { error: 'Confirme que a pessoa tem 18 anos ou mais.' }),
});
export type CriarPotencial = z.input<typeof criarPotencialSchema>;
export type CriarPotencialValidado = z.output<typeof criarPotencialSchema>;

export const atualizarPotencialSchema = z
  .strictObject({ ...camposDoPotencial, etapa: etapaEditavelSchema })
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarPotencial = z.input<typeof atualizarPotencialSchema>;
export type AtualizarPotencialValidado = z.output<typeof atualizarPotencialSchema>;

/** Colunas que a lista de potenciais ordena. A etapa segue a ordem do funil, não a alfabética. */
export const COLUNAS_ORDENAVEIS_DE_POTENCIAIS = ['nome', 'etapa', 'proximoContatoEm', 'ultimoContatoEm'] as const;

export const listarPotenciaisQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DE_POTENCIAIS).shape,
  busca: z.string().trim().max(100).optional(),
  /** Uma etapa, "em_andamento" (padrão: as cinco etapas abertas) ou "todas". */
  etapa: z.enum([...ETAPAS_DO_POTENCIAL, 'em_andamento', 'todas']).default('em_andamento'),
  /** Só quem está com o retorno atrasado (próximo contato antes de hoje, funil em andamento). */
  atrasados: z.stringbool().optional(),
  /** Só estes potenciais (até 100). Para achar os de qualquer etapa, use junto etapa=todas. */
  ids: idsQuerySchema.optional(),
});
export type ListarPotenciaisQuery = z.input<typeof listarPotenciaisQuerySchema>;
export type ListarPotenciaisQueryValidada = z.output<typeof listarPotenciaisQuerySchema>;

const referenciaSchema = z.object({ id: z.uuid(), nome: z.string() });

export const potencialSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  telefone: z.string().nullable(),
  email: z.string().nullable(),
  etapa: z.enum(ETAPAS_DO_POTENCIAL),
  proximaAcao: z.string().nullable(),
  proximoContatoEm: z.string().nullable(),
  ultimoContatoEm: z.string().nullable(),
  /** Próximo contato antes de hoje com o funil em andamento (calculado no fuso da unidade). */
  retornoAtrasado: z.boolean(),
  iniciadora: referenciaSchema.nullable(),
  consultora: referenciaSchema.nullable(),
  convertidoEm: z.string().nullable(),
  observacoes: z.string().nullable(),
  /** Quando e por quem a maioridade foi confirmada. Vazio só em cadastros anteriores à regra. */
  maioridadeConfirmadaEm: z.string().nullable(),
  maioridadeConfirmadaPor: z.uuid().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Potencial = z.infer<typeof potencialSchema>;

/**
 * Registro de contato com o potencial ("Registrar contato" da tela 03). Grava a interação e, se vierem,
 * atualiza a etapa, a próxima ação e o próximo contato do potencial, tudo na mesma transação.
 * Quem registrou vem do token (a pessoa logada), nunca do corpo.
 */
export const registrarContatoSchema = z.strictObject({
  /** Dia do contato; sem ele, vale hoje. Não pode ser no futuro. */
  ocorridoEm: z.iso.date('Data inválida.').optional(),
  canal: z.enum(CANAIS_DE_CONTATO, { error: 'Escolha o canal do contato.' }),
  resposta: textoOpcional(500),
  interesse: z.enum(NIVEIS_DE_INTERESSE, { error: 'Interesse inválido.' }).nullable().optional(),
  etapa: etapaEditavelSchema.optional(),
  proximaAcao: textoOpcional(200),
  proximoContatoEm: dataOpcionalSchema,
});
export type RegistrarContato = z.input<typeof registrarContatoSchema>;
export type RegistrarContatoValidado = z.output<typeof registrarContatoSchema>;

export const interacaoSchema = z.object({
  id: z.uuid(),
  ocorridoEm: z.string(),
  canal: z.enum(CANAIS_DE_CONTATO),
  resposta: z.string().nullable(),
  interesse: z.enum(NIVEIS_DE_INTERESSE).nullable(),
  /** Etapa definida neste contato (null = não mudou). */
  etapaNova: z.enum(ETAPAS_DO_POTENCIAL).nullable(),
  proximaAcao: z.string().nullable(),
  proximoContatoEm: z.string().nullable(),
  registradaPor: referenciaSchema.nullable(),
  criadoEm: z.string(),
});
export type Interacao = z.infer<typeof interacaoSchema>;

/**
 * Conversão (início confirmado): cria a consultora com os dados do potencial ou vincula uma já cadastrada,
 * "sem repetir o cadastro" (PDF). Na criação, a iniciadora padrão é a do potencial e a data de início
 * padrão é hoje.
 */
export const converterPotencialSchema = z.discriminatedUnion('modo', [
  z.strictObject({
    modo: z.literal('criar'),
    codigoMk: codigoMkSchema.nullable().optional(),
    dataInicio: dataOpcionalSchema,
    iniciadoraId: idSchema.nullable().optional(),
  }),
  z.strictObject({
    modo: z.literal('vincular'),
    consultoraId: idSchema,
  }),
]);
export type ConverterPotencial = z.input<typeof converterPotencialSchema>;
export type ConverterPotencialValidado = z.output<typeof converterPotencialSchema>;

export const conversaoDePotencialSchema = z.object({
  potencial: potencialSchema,
  consultora: consultoraSchema,
});
export type ConversaoDePotencial = z.infer<typeof conversaoDePotencialSchema>;

export const resumoPotenciaisSchema = z.object({
  /** Contatos registrados hoje (a "abordagem diária" do PDF). */
  contatosHoje: z.number().int(),
  /** Conversões confirmadas no mês corrente. */
  iniciosNoMes: z.number().int(),
  retornosAtrasados: z.number().int(),
  emAndamento: z.number().int(),
  porEtapa: z.array(z.object({ etapa: z.enum(ETAPAS_DO_POTENCIAL), quantidade: z.number().int() })),
});
export type ResumoPotenciais = z.infer<typeof resumoPotenciaisSchema>;
