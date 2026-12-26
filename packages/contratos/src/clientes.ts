/**
 * Contrato das CLIENTES (tela 05, primeira parte: a ficha). Regras e decisões: docs/servicos/execucao.md#clientes
 * e docs/adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md.
 *
 * - A cliente é da UNIDADE. Só a diretora e a administradora acessam (permissão `cliente`).
 * - A ficha não tem campo de texto livre e não guarda dado de saúde (LGPD, D5): as opções são fechadas e usam
 *   termos de cosmético. As listas e o texto do consentimento foram aprovados por escrito em 10/12/2026; mudar
 *   uma opção é trocar a constante e criar uma migração nova para o CHECK do banco.
 * - 18 anos ou mais: o cadastro exige a confirmação. Não se pede data de nascimento; o serviço grava quando e
 *   quem confirmou (do token, nunca do corpo).
 * - O canal preferido serve ao atendimento e NÃO autoriza ofertas. O consentimento de ofertas é um registro à
 *   parte, só de acréscimo, com a data, o canal e o texto final, que o servidor monta com o nome configurado na
 *   unidade (o corpo da requisição nunca traz o texto).
 */
import { z } from './zod.js';
import { idsQuerySchema, ordenacaoQuerySchema, paginacaoQuerySchema } from './comum.js';
import { emailOpcionalSchema, telefoneOpcionalSchema } from './consultoras.js';

/** Tipo de pele (uma opção). */
export const TIPOS_DE_PELE = ['seca', 'normal', 'mista', 'oleosa'] as const;
export type TipoDePele = (typeof TIPOS_DE_PELE)[number];
export const ROTULOS_DOS_TIPOS_DE_PELE: Readonly<Record<TipoDePele, string>> = {
  seca: 'Seca',
  normal: 'Normal',
  mista: 'Mista',
  oleosa: 'Oleosa',
};

/**
 * Necessidades da pele (várias). Termos de cosmético: nenhuma opção indica condição de saúde, como alergia, acne,
 * rosácea, dermatite, melasma, pele sensível, gestação, amamentação, medicamento ou tratamento dermatológico
 * (LGPD, D5).
 */
export const NECESSIDADES_DA_PELE = [
  'hidratacao',
  'oleosidade',
  'cravos_e_poros',
  'manchas',
  'linhas_finas_e_firmeza',
  'luminosidade',
  'protecao_solar',
  'area_dos_olhos',
] as const;
export type NecessidadeDaPele = (typeof NECESSIDADES_DA_PELE)[number];
export const ROTULOS_DAS_NECESSIDADES_DA_PELE: Readonly<Record<NecessidadeDaPele, string>> = {
  hidratacao: 'Hidratação',
  oleosidade: 'Oleosidade',
  cravos_e_poros: 'Cravos e poros',
  manchas: 'Manchas',
  linhas_finas_e_firmeza: 'Linhas finas e firmeza',
  luminosidade: 'Luminosidade',
  protecao_solar: 'Proteção solar no dia a dia',
  area_dos_olhos: 'Área dos olhos',
};

/** Produtos de interesse (vários). */
export const PRODUTOS_DE_INTERESSE = [
  'cuidados_com_a_pele',
  'maquiagem',
  'fragrancias',
  'corpo_e_banho',
  'linha_masculina',
  'kits_e_presentes',
] as const;
export type ProdutoDeInteresse = (typeof PRODUTOS_DE_INTERESSE)[number];
export const ROTULOS_DOS_PRODUTOS_DE_INTERESSE: Readonly<Record<ProdutoDeInteresse, string>> = {
  cuidados_com_a_pele: 'Cuidados com a pele',
  maquiagem: 'Maquiagem',
  fragrancias: 'Fragrâncias',
  corpo_e_banho: 'Corpo e banho',
  linha_masculina: 'Linha masculina',
  kits_e_presentes: 'Kits e presentes',
};

/**
 * Canais de contato com a cliente. Servem ao canal preferido (atendimento e pós-venda) e ao canal por onde o
 * consentimento de ofertas veio. O canal preferido não autoriza ofertas.
 */
export const CANAIS_DA_CLIENTE = ['whatsapp', 'ligacao', 'email', 'presencial'] as const;
export type CanalDaCliente = (typeof CANAIS_DA_CLIENTE)[number];
export const ROTULOS_DOS_CANAIS_DA_CLIENTE: Readonly<Record<CanalDaCliente, string>> = {
  whatsapp: 'WhatsApp',
  ligacao: 'Ligação',
  email: 'E-mail',
  presencial: 'Presencial',
};

/** Tamanho máximo do nome que entra no texto do consentimento. */
export const TAMANHO_MAXIMO_DO_NOME_DA_CONSULTORA = 120;

/**
 * Texto do consentimento de ofertas, com o nome configurado na unidade (aprovado em 10/12/2026). Ganha um link para o aviso de privacidade quando ele existir. Quem monta é o SERVIDOR, que grava o texto final
 * em cada concessão: mudar o nome ou o modelo depois não altera o que já foi aceito.
 */
export function textoDoConsentimentoDeOfertas(nomeDaConsultora: string): string {
  return (
    `Aceito receber de ${nomeDaConsultora}, minha consultora de beleza independente, ofertas, promoções e ` +
    'lançamentos por WhatsApp, ligação ou e-mail. Posso cancelar quando quiser, é só avisar.'
  );
}

/** Primeiro dia aceito na data do consentimento (pega erro de digitação no ano, como 0202). */
export const PRIMEIRO_DIA_DO_CONSENTIMENTO = '2000-01-01';

/** Opção única e opcional: vazio vira `null` (opção "apagada" no formulário). */
function opcaoOpcional<const T extends readonly [string, ...string[]]>(valores: T, mensagem: string) {
  return z
    .union([z.literal(''), z.enum(valores, { error: mensagem })])
    .transform((valor) => (valor === '' ? null : valor))
    .nullable()
    .optional();
}

/** Várias opções: sem repetição e sempre na ordem da lista (a ficha mostra e guarda igual). */
function opcoes<const T extends readonly [string, ...string[]]>(valores: T, mensagem: string) {
  return z
    .array(z.enum(valores, { error: mensagem }))
    .max(valores.length, 'Opção repetida.')
    .transform((escolhidas) => valores.filter((valor) => escolhidas.includes(valor)))
    .optional();
}

const camposDaCliente = {
  nome: z.string().trim().min(2, 'Informe o nome.').max(120),
  telefone: telefoneOpcionalSchema,
  email: emailOpcionalSchema,
  tipoDePele: opcaoOpcional(TIPOS_DE_PELE, 'Tipo de pele inválido.'),
  necessidades: opcoes(NECESSIDADES_DA_PELE, 'Necessidade inválida.'),
  interesses: opcoes(PRODUTOS_DE_INTERESSE, 'Produto de interesse inválido.'),
  canalPreferido: opcaoOpcional(CANAIS_DA_CLIENTE, 'Canal inválido.'),
};

export const criarClienteSchema = z.strictObject({
  ...camposDaCliente,
  /**
   * Confirmação de que a cliente tem 18 anos ou mais (LGPD: menores não entram no sistema). Só no cadastro: a edição
   * não aceita o campo.
   */
  maioridadeConfirmada: z.literal(true, { error: 'Confirme que a cliente tem 18 anos ou mais.' }),
});
export type CriarCliente = z.input<typeof criarClienteSchema>;
export type CriarClienteValidado = z.output<typeof criarClienteSchema>;

/** Edição parcial da ficha. Consentimento, confirmação de idade e arquivamento têm rotas próprias. */
export const atualizarClienteSchema = z
  .strictObject(camposDaCliente)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarCliente = z.input<typeof atualizarClienteSchema>;
export type AtualizarClienteValidado = z.output<typeof atualizarClienteSchema>;

/** Colunas que a lista de clientes ordena: a tabela só tem o nome para ordenar. */
export const COLUNAS_ORDENAVEIS_DE_CLIENTES = ['nome'] as const;

export const listarClientesQuerySchema = z.strictObject({
  ...paginacaoQuerySchema.shape,
  ...ordenacaoQuerySchema(COLUNAS_ORDENAVEIS_DE_CLIENTES).shape,
  /** Parte do nome, do e-mail ou do telefone (só os dígitos contam no telefone). */
  busca: z.string().trim().max(100).optional(),
  situacao: z.enum(['ativas', 'arquivadas', 'todas']).default('ativas'),
  /** Só estas clientes (até 100). Para achar também as arquivadas, use junto situacao=todas. */
  ids: idsQuerySchema.optional(),
});
export type ListarClientesQuery = z.input<typeof listarClientesQuerySchema>;
export type ListarClientesQueryValidada = z.output<typeof listarClientesQuerySchema>;

/**
 * Registro de uma concessão (`consente: true`) ou revogação (`false`) do consentimento de ofertas. A data é a
 * informada (quando a cliente aceitou ou pediu para parar), nunca no futuro; o serviço grava também quando e por
 * quem o registro foi feito. O texto não vem do corpo: o servidor o monta.
 */
export const registrarConsentimentoDeOfertasSchema = z.strictObject({
  consente: z.boolean({ error: 'Informe se a cliente aceita ou não receber ofertas.' }),
  data: z.iso
    .date('Data inválida.')
    .refine((dia) => dia >= PRIMEIRO_DIA_DO_CONSENTIMENTO, 'Use uma data a partir de 2000.'),
  canal: z.enum(CANAIS_DA_CLIENTE, {
    error: (problema) => (problema.input === undefined ? 'Escolha o canal.' : 'Canal inválido.'),
  }),
});
export type RegistrarConsentimentoDeOfertas = z.input<typeof registrarConsentimentoDeOfertasSchema>;
export type RegistrarConsentimentoDeOfertasValidado = z.output<typeof registrarConsentimentoDeOfertasSchema>;

/** Nome que entra no texto do consentimento: uma linha, sem caracteres de controle. */
export const nomeDaConsultoraSchema = z
  .string()
  .trim()
  .min(2, 'Informe o nome.')
  .max(TAMANHO_MAXIMO_DO_NOME_DA_CONSULTORA)
  .regex(/^[^\p{Cc}]+$/u, 'Use só uma linha, sem quebras.');

/** Configurações de clientes da unidade. Hoje, só o nome que entra no texto do consentimento. */
export const salvarConfiguracaoDeClientesSchema = z.strictObject({ nomeDaConsultora: nomeDaConsultoraSchema });
export type SalvarConfiguracaoDeClientes = z.input<typeof salvarConfiguracaoDeClientesSchema>;
export type SalvarConfiguracaoDeClientesValidada = z.output<typeof salvarConfiguracaoDeClientesSchema>;

export const configuracaoDeClientesSchema = z.object({
  /** `null` enquanto a unidade não configurou: aí não dá para registrar consentimento. */
  nomeDaConsultora: z.string().nullable(),
  /** O texto que a próxima concessão vai gravar, ou `null` sem o nome. */
  textoDoConsentimento: z.string().nullable(),
  atualizadoEm: z.string().nullable(),
});
export type ConfiguracaoDeClientes = z.infer<typeof configuracaoDeClientesSchema>;

export const consentimentoDeOfertasSchema = z.object({
  id: z.uuid(),
  consente: z.boolean(),
  /** Data informada (AAAA-MM-DD). */
  data: z.string(),
  canal: z.enum(CANAIS_DA_CLIENTE),
  /** Texto final que a cliente aceitou; `null` na revogação. */
  texto: z.string().nullable(),
  /** Quando e por quem o registro foi feito (do token). */
  registradoEm: z.string(),
  registradoPor: z.uuid(),
  registradoPorNome: z.string(),
});
export type ConsentimentoDeOfertas = z.infer<typeof consentimentoDeOfertasSchema>;

export const clienteSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  telefone: z.string().nullable(),
  email: z.string().nullable(),
  tipoDePele: z.enum(TIPOS_DE_PELE).nullable(),
  necessidades: z.array(z.enum(NECESSIDADES_DA_PELE)),
  interesses: z.array(z.enum(PRODUTOS_DE_INTERESSE)),
  canalPreferido: z.enum(CANAIS_DA_CLIENTE).nullable(),
  /** Quando e por quem a maioridade foi confirmada (sempre presentes: a tabela nasceu com a regra). */
  maioridadeConfirmadaEm: z.string(),
  maioridadeConfirmadaPor: z.uuid(),
  /** Último registro do consentimento de ofertas; `null` = nunca registrado, que vale como "não". */
  consentimentoDeOfertas: consentimentoDeOfertasSchema.nullable(),
  arquivadaEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Cliente = z.infer<typeof clienteSchema>;

/** Diz se a cliente aceita receber ofertas hoje (sem registro, não aceita). */
export function aceitaOfertas(cliente: Pick<Cliente, 'consentimentoDeOfertas'>): boolean {
  return cliente.consentimentoDeOfertas?.consente ?? false;
}
