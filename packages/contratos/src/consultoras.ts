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
import { emailSchema, idSchema, idsQuerySchema, paginacaoQuerySchema } from './comum.js';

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
 * Status oficial como vem do sistema da Mary Kay (ex.: "A3", "APN").
 * A lista oficial ainda será confirmada; até lá guardamos o código curto e mostramos
 * "A confirmar" quando estiver vazio. Ver docs/requisitos/pendencias.md.
 */
export const statusOficialSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,10}$/, 'Use o código oficial (ex.: A3), com até 10 letras ou números.');

/** Telefone: aceita máscara na digitação, guarda só dígitos (e "+" opcional no início). */
export const telefoneSchema = z
  .string()
  .trim()
  .transform((valor) => valor.replace(/[\s().-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{10,15}$/, 'Telefone inválido. Inclua o DDD.'));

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

export const listarConsultorasQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  busca: z.string().trim().max(100).optional(),
  status: z
    .union([z.literal('A_CONFIRMAR'), statusOficialSchema])
    .optional()
    .describe('Código oficial ou A_CONFIRMAR (sem status)'),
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
