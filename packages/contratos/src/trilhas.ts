/**
 * Contrato das TRILHAS INDIVIDUAIS (tela 10): a trilha padrão da unidade (etapas com tema, conteúdo, tarefa e link) e
 * o plano individual de cada consultora. Regras e decisões: docs/servicos/desenvolvimento.md e
 * docs/adr/0028-trilhas-com-plano-copiado-da-padrao.md.
 *
 * - Critério de aceite do PDF: "plano individual sem alterar a trilha padrão". O plano COPIA as etapas da trilha
 *   quando é criado; daí em diante, mudar o plano não muda a trilha, e mudar a trilha não muda os planos.
 * - A trilha começa vazia: a diretora cadastra as etapas (o conteúdo oficial ainda não chegou:
 *   docs/requisitos/pendencias.md).
 * - Cada etapa tem um ID fixo: editar, mover e remover não dependem da posição, que muda quando a lista muda.
 * - A consultora é guardada só pelo ID (ADR 0021). O nome vem da equipe, na tela.
 */
import { z } from './zod.js';
import { idSchema } from './comum.js';
import { textoOpcional } from './consultoras.js';

/** Limites que deixam as listas com tamanho conhecido, sem paginação (ver a ADR). */
export const MAXIMO_DE_TRILHAS_POR_UNIDADE = 20;
export const MAXIMO_DE_ETAPAS = 60;
/** Planos devolvidos de uma vez, os mais recentes primeiro. */
export const MAXIMO_DE_PLANOS_NA_LISTA = 200;

/**
 * Link do conteúdo: só `https://` com domínio, sem usuário e senha no endereço. Recusa `javascript:`, `data:` e
 * `http:` (o link vira `href` na tela). Texto vazio vira `null` (campo apagado no formulário).
 */
export const linkDaEtapaSchema = z
  .string()
  .trim()
  .max(500, 'Link longo demais.')
  .transform((valor) => (valor === '' ? null : valor))
  .pipe(
    z
      .url({ protocol: /^https$/, hostname: z.regexes.domain, error: 'Use um link que comece com https://.' })
      // O Zod roda esta verificação mesmo quando a anterior falhou: endereço inválido já foi recusado lá.
      .refine((valor) => {
        try {
          const endereco = new URL(valor);
          return endereco.username === '' && endereco.password === '';
        } catch {
          return true;
        }
      }, 'O link não pode ter usuário e senha.')
      .nullable(),
  )
  .nullable()
  .optional();

/** Conteúdo de uma etapa (um dia da trilha): tema, conteúdo, tarefa do dia e link. O ID é dado pelo servidor. */
export const etapaSchema = z.strictObject({
  tema: z.string().trim().min(2, 'Informe o tema.').max(100),
  conteudo: textoOpcional(2000),
  tarefa: textoOpcional(1000),
  link: linkDaEtapaSchema,
});
export type EtapaEntrada = z.input<typeof etapaSchema>;
export type EtapaValidada = z.output<typeof etapaSchema>;

/** Leva a etapa para outra posição da lista (1 = primeira). Posição além do fim vira a última. */
export const moverEtapaSchema = z.strictObject({
  posicao: z.number().int().min(1, 'Posição inválida.').max(MAXIMO_DE_ETAPAS, 'Posição inválida.'),
});
export type MoverEtapa = z.input<typeof moverEtapaSchema>;
export type MoverEtapaValidado = z.output<typeof moverEtapaSchema>;

const etapaSaidaSchema = z.object({
  id: z.uuid(),
  tema: z.string(),
  conteudo: z.string().nullable(),
  tarefa: z.string().nullable(),
  link: z.string().nullable(),
});
export type Etapa = z.infer<typeof etapaSaidaSchema>;

const etapaDoPlanoSaidaSchema = etapaSaidaSchema.extend({
  /** "Assistiu x executou" (PDF): o dia em que a consultora assistiu ao conteúdo e o dia em que fez a tarefa. */
  assistidoEm: z.string().nullable(),
  executadoEm: z.string().nullable(),
  observacoes: z.string().nullable(),
});
export type EtapaDoPlano = z.infer<typeof etapaDoPlanoSaidaSchema>;

const camposDaTrilha = {
  nome: z.string().trim().min(2, 'Informe o nome da trilha.').max(100),
  descricao: textoOpcional(1000),
};

export const criarTrilhaSchema = z.strictObject(camposDaTrilha);
export type CriarTrilha = z.input<typeof criarTrilhaSchema>;
export type CriarTrilhaValidada = z.output<typeof criarTrilhaSchema>;

export const atualizarTrilhaSchema = z
  .strictObject(camposDaTrilha)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarTrilha = z.input<typeof atualizarTrilhaSchema>;
export type AtualizarTrilhaValidada = z.output<typeof atualizarTrilhaSchema>;

const situacaoSchema = z.enum(['ativos', 'arquivados', 'todos']).default('ativos');

export const listarTrilhasQuerySchema = z.strictObject({
  /** "ativos" (padrão) esconde as arquivadas. */
  situacao: situacaoSchema,
});
export type ListarTrilhasQuery = z.input<typeof listarTrilhasQuerySchema>;
export type ListarTrilhasQueryValidada = z.output<typeof listarTrilhasQuerySchema>;

export const trilhaSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  descricao: z.string().nullable(),
  etapas: z.array(etapaSaidaSchema),
  /** Planos não arquivados criados a partir desta trilha. */
  planosEmAndamento: z.number().int(),
  arquivadoEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Trilha = z.infer<typeof trilhaSchema>;

const dataSchema = z.iso.date('Data inválida.');

/** Prazo nunca antes do início (datas AAAA-MM-DD comparam certo como texto). */
const prazoDepoisDoInicio = (dados: { inicio?: string | undefined; prazo?: string | null | undefined }) =>
  !dados.inicio || !dados.prazo || dados.prazo >= dados.inicio;
const mensagemDoPrazo = { message: 'O prazo precisa ser no dia do início ou depois.', path: ['prazo'] };

/**
 * Cria o plano de uma consultora a partir de uma trilha: as etapas são COPIADAS. Sem início, vale hoje no fuso da
 * unidade.
 */
export const criarPlanoSchema = z
  .strictObject({
    consultoraId: idSchema,
    trilhaId: idSchema,
    /** Objetivo do plano (ex.: "Qualificação até dezembro", exemplo do PDF). */
    objetivo: textoOpcional(200),
    inicio: dataSchema.optional(),
    prazo: dataSchema.nullable().optional(),
    observacoes: textoOpcional(1000),
  })
  .refine(prazoDepoisDoInicio, mensagemDoPrazo);
export type CriarPlano = z.input<typeof criarPlanoSchema>;
export type CriarPlanoValidado = z.output<typeof criarPlanoSchema>;

export const atualizarPlanoSchema = z
  .strictObject({
    objetivo: textoOpcional(200),
    inicio: dataSchema.optional(),
    prazo: dataSchema.nullable().optional(),
    observacoes: textoOpcional(1000),
  })
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.')
  .refine(prazoDepoisDoInicio, mensagemDoPrazo);
export type AtualizarPlano = z.input<typeof atualizarPlanoSchema>;
export type AtualizarPlanoValidado = z.output<typeof atualizarPlanoSchema>;

export const listarPlanosQuerySchema = z.strictObject({
  consultoraId: idSchema.optional(),
  trilhaId: idSchema.optional(),
  /** "ativos" (padrão) esconde os arquivados. */
  situacao: situacaoSchema,
});
export type ListarPlanosQuery = z.input<typeof listarPlanosQuerySchema>;
export type ListarPlanosQueryValidada = z.output<typeof listarPlanosQuerySchema>;

/**
 * Marca o que a consultora fez numa etapa do plano ("assistiu x executou"). Substitui o que havia: campo ausente
 * fica vazio. As datas não podem estar no futuro.
 */
export const registrarEtapaDoPlanoSchema = z.strictObject({
  assistidoEm: dataSchema.nullable().optional(),
  executadoEm: dataSchema.nullable().optional(),
  observacoes: textoOpcional(1000),
});
export type RegistrarEtapaDoPlano = z.input<typeof registrarEtapaDoPlanoSchema>;
export type RegistrarEtapaDoPlanoValidado = z.output<typeof registrarEtapaDoPlanoSchema>;

export const planoSchema = z.object({
  id: z.uuid(),
  consultoraId: z.uuid(),
  trilhaId: z.uuid(),
  /** Nome atual da trilha de origem (a trilha nunca é apagada). */
  nomeDaTrilha: z.string(),
  objetivo: z.string().nullable(),
  inicio: z.string(),
  prazo: z.string().nullable(),
  observacoes: z.string().nullable(),
  etapas: z.array(etapaDoPlanoSaidaSchema),
  arquivadoEm: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type PlanoIndividual = z.infer<typeof planoSchema>;

/** Quantas etapas do plano foram assistidas e executadas. */
export function progressoDoPlano(plano: Pick<PlanoIndividual, 'etapas'>): {
  total: number;
  assistidas: number;
  executadas: number;
} {
  return {
    total: plano.etapas.length,
    assistidas: plano.etapas.filter((etapa) => etapa.assistidoEm !== null).length,
    executadas: plano.etapas.filter((etapa) => etapa.executadoEm !== null).length,
  };
}
