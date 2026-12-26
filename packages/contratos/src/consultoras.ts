/**
 * Contrato do cadastro de consultoras: o cadastro único que conecta as demais áreas
 * (tela 02 da especificação; regras em docs/servicos/equipe.md#consultoras).
 *
 * Os MESMOS schemas validam a requisição na API e os formulários da web/app.
 * Objetos de entrada usam `z.strictObject`: campo desconhecido é REJEITADO (não ignorado),
 * o que impede "atribuição em massa" de campos que o cliente não deveria controlar
 * (ex.: `unidadeId`, `arquivadaEm`, `criadoPor`).
 */
import { z } from './zod.js';
import { emailSchema, idSchema, idsQuerySchema, ordenacaoQuerySchema, paginacaoQuerySchema } from './comum.js';

/** Remove espaços nas pontas e transforma texto vazio em `null` (campo "apagado" no formulário). */
export const textoOpcional = (maximo: number) =>
  z
    .string()
    .trim()
    .max(maximo)
    .transform((valor) => (valor === '' ? null : valor))
    .nullable()
    .optional();

/**
 * Código MK. O formato oficial ainda não foi confirmado (docs/requisitos/pendencias.md);
 * por ora aceitamos letras e números, de 3 a 20 caracteres, sempre em maiúsculas.
 */
export const codigoMkSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{3,20}$/, 'Use de 3 a 20 letras ou números.');

/**
 * Status oficial como vem do sistema da Mary Kay (ex.: "A3"). A diretora confirmou a lista em 05/12/2026
 * (`STATUS_OFICIAIS`), mas falta saber se a terminada vem com número ("T2"), então o campo continua aceitando
 * qualquer código curto. Vazio aparece como "A confirmar". Ver docs/requisitos/pendencias.md.
 */
export const statusOficialSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,10}$/, 'Use o código oficial (ex.: A3), com até 10 letras ou números.');

/**
 * Status confirmados pela diretora em 05/12/2026: A1 a A3 = ativa (A1 é o mês do pedido; A2 e A3, os dois meses
 * seguintes), P1 a P3 = inativa, T = terminada, N = nova.
 */
export const STATUS_OFICIAIS = ['A1', 'A2', 'A3', 'P1', 'P2', 'P3', 'T', 'N'] as const;

/** Os status que contam como "ativa" no painel e na lista: ativas = A1 + A2 + A3 (confirmado em 05/12/2026). */
export const STATUS_ATIVOS = ['A1', 'A2', 'A3'] as const;

/**
 * A lista oficial de status é curta; o limite barra listas gigantes (abuso) sem atrapalhar o uso. Vale para o
 * filtro da lista de consultoras e para as listas da configuração da reativação.
 */
export const MAXIMO_DE_STATUS_POR_LISTA = 20;

/**
 * Telefone brasileiro: DDD + número, 10 ou 11 dígitos. Aceita a máscara da digitação ("(11) 91234-5678",
 * `mascararTelefone`) e guarda só os dígitos. Letra, "+" e código do país são recusados.
 */
export const telefoneSchema = z
  .string()
  .trim()
  .transform((valor) => valor.replace(/[\s().-]/g, ''))
  .pipe(z.string().regex(/^\d{10,11}$/, 'Telefone inválido. Use DDD e número, com 10 ou 11 dígitos.'));

/** Telefone opcional: vazio vira `null`. Mesma regra em consultoras e potenciais. */
export const telefoneOpcionalSchema = z
  .union([z.literal(''), telefoneSchema])
  .transform((valor) => (valor === '' ? null : valor))
  .nullable()
  .optional();

/** E-mail opcional, guardado em minúsculas: vazio vira `null`. */
export const emailOpcionalSchema = z
  .union([z.literal(''), emailSchema])
  .transform((valor) => (valor === '' ? null : valor.toLowerCase()))
  .nullable()
  .optional();

/** Data no formato AAAA-MM-DD, opcional. */
export const dataOpcionalSchema = z.iso.date('Data inválida.').nullable().optional();

const camposEditaveis = {
  nome: z.string().trim().min(2, 'Informe o nome.').max(120),
  codigoMk: codigoMkSchema.nullable().optional(),
  telefone: telefoneOpcionalSchema,
  email: emailOpcionalSchema,
  dataInicio: dataOpcionalSchema,
  iniciadoraId: idSchema.nullable().optional(),
  statusOficial: z
    .union([z.literal(''), statusOficialSchema])
    .transform((valor) => (valor === '' ? null : valor))
    .nullable()
    .optional(),
  observacoes: textoOpcional(2000),
};

export const criarConsultoraSchema = z.strictObject(camposEditaveis);
export type CriarConsultora = z.input<typeof criarConsultoraSchema>;
export type CriarConsultoraValidada = z.output<typeof criarConsultoraSchema>;

export const atualizarConsultoraSchema = z
  .strictObject(camposEditaveis)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarConsultora = z.input<typeof atualizarConsultoraSchema>;
export type AtualizarConsultoraValidada = z.output<typeof atualizarConsultoraSchema>;

/** Colunas que a lista de consultoras ordena (cabeçalho da tela 02). */
export const COLUNAS_ORDENAVEIS_DE_CONSULTORAS = ['nome', 'codigoMk', 'statusOficial', 'dataInicio'] as const;

export const listarConsultorasQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DE_CONSULTORAS).shape,
  busca: z.string().trim().max(100).optional(),
  /** Um ou mais códigos separados por vírgula (`A1,A2,A3` traz as ativas); A_CONFIRMAR traz quem não tem status. */
  status: z
    .string()
    .transform((texto) => texto.split(','))
    .pipe(
      z
        .array(z.union([z.literal('A_CONFIRMAR'), statusOficialSchema]))
        .min(1)
        .max(MAXIMO_DE_STATUS_POR_LISTA, `Informe no máximo ${MAXIMO_DE_STATUS_POR_LISTA} status.`),
    )
    .optional()
    .describe('Códigos oficiais separados por vírgula, ou A_CONFIRMAR (sem status)'),
  situacao: z.enum(['ativas', 'arquivadas', 'todas']).default('ativas'),
  /** Só estas consultoras (até 100). Para achar também as arquivadas, use junto situacao=todas. */
  ids: idsQuerySchema.optional(),
});
export type ListarConsultorasQuery = z.input<typeof listarConsultorasQuerySchema>;

export const consultoraSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  codigoMk: z.string().nullable(),
  telefone: z.string().nullable(),
  email: z.string().nullable(),
  dataInicio: z.string().nullable(),
  iniciadora: z.object({ id: z.uuid(), nome: z.string() }).nullable(),
  statusOficial: z.string().nullable(),
  observacoes: z.string().nullable(),
  arquivadaEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Consultora = z.infer<typeof consultoraSchema>;

export const resumoConsultorasSchema = z.object({
  total: z.number().int(),
  arquivadas: z.number().int(),
  porStatus: z.array(z.object({ status: z.string().nullable(), quantidade: z.number().int() })),
});
export type ResumoConsultoras = z.infer<typeof resumoConsultorasSchema>;

/** Uma linha do histórico de alterações (gerado por gatilho no banco; ver docs/servicos/equipe.md#histórico-de-alterações). */
export const alteracaoSchema = z.object({
  id: z.uuid(),
  operacao: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  usuario: z.object({ id: z.uuid(), nome: z.string() }).nullable(),
  camposAlterados: z.array(z.string()),
  dadosAnteriores: z.record(z.string(), z.unknown()).nullable(),
  dadosNovos: z.record(z.string(), z.unknown()).nullable(),
  ocorridoEm: z.string(),
});
export type Alteracao = z.infer<typeof alteracaoSchema>;
