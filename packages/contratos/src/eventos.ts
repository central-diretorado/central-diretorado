/**
 * Contrato dos EVENTOS trocados entre serviços pelo RabbitMQ (troca "central.eventos", do tipo topic).
 *
 * Regras (docs/arquitetura/eventos.md):
 * - O tipo do evento é a routing key ("consultora.criada"): quem consome assina por padrão ("consultora.*").
 * - `id` é único por evento: o consumidor usa para ignorar entregas repetidas (a entrega é "pelo menos uma vez").
 * - `versao` muda quando o formato de `dados` muda de forma incompatível; consumidores aceitam as versões que conhecem.
 * - Minimização de dados (LGPD): o evento leva só o que outros serviços precisam. Telefone, e-mail e
 *   observações NÃO trafegam no barramento; quem precisar consulta a API do dono do dado.
 */
import { pessoaNoRegistroSchema, protocoloSchema } from './titulares.js';
import { z } from './zod.js';

export const SERVICOS = ['identidade', 'equipe', 'execucao', 'desenvolvimento'] as const;
export type Servico = (typeof SERVICOS)[number];

export const envelopeDeEventoSchema = z.object({
  id: z.string().min(1).max(64),
  tipo: z.string().regex(/^[a-z]+(\.[a-z_]+)+$/),
  versao: z.number().int().positive(),
  origem: z.enum(SERVICOS),
  unidadeId: z.uuid(),
  ocorridoEm: z.iso.datetime(),
  dados: z.unknown(),
});
export type EnvelopeDeEvento<D = unknown> = Omit<z.infer<typeof envelopeDeEventoSchema>, 'dados'> & { dados: D };

/** O que o serviço grava na caixa de saída (o envelope completo é montado na publicação). */
export interface CargaDeEvento<D = unknown> {
  versao: number;
  unidadeId: string;
  dados: D;
}

// ---------------------------------------------------------------- eventos do serviço de equipe

export const EVENTOS_DE_CONSULTORA = {
  criada: 'consultora.criada',
  atualizada: 'consultora.atualizada',
  arquivada: 'consultora.arquivada',
  /** Cadastro DESARQUIVADO (nome antigo, mantido para não quebrar consumidores). A reativação da tela 04 é `reativacao.confirmada`. */
  reativada: 'consultora.reativada',
} as const;
export type TipoDeEventoDeConsultora = (typeof EVENTOS_DE_CONSULTORA)[keyof typeof EVENTOS_DE_CONSULTORA];

export const dadosDeConsultoraNoEventoSchema = z.object({
  consultoraId: z.uuid(),
  nome: z.string(),
  codigoMk: z.string().nullable(),
  statusOficial: z.string().nullable(),
  dataInicio: z.string().nullable(),
  iniciadoraId: z.uuid().nullable(),
  arquivada: z.boolean(),
});
export type DadosDeConsultoraNoEvento = z.infer<typeof dadosDeConsultoraNoEventoSchema>;

/**
 * Início confirmado: um potencial virou consultora (criada agora ou já cadastrada e vinculada).
 * É o sinal para "início confirmado entra nas metas do mês" (PDF, tela 03). Só ids e datas: nome e
 * contato do potencial não trafegam no barramento.
 */
export const EVENTOS_DE_POTENCIAL = {
  convertido: 'potencial.convertido',
} as const;
export type TipoDeEventoDePotencial = (typeof EVENTOS_DE_POTENCIAL)[keyof typeof EVENTOS_DE_POTENCIAL];

export const dadosDePotencialConvertidoSchema = z.object({
  potencialId: z.uuid(),
  consultoraId: z.uuid(),
  /** true = a consultora foi criada na conversão; false = uma consultora já cadastrada foi vinculada. */
  consultoraCriada: z.boolean(),
  dataInicio: z.iso.date().nullable(),
  convertidoEm: z.iso.datetime(),
});
export type DadosDePotencialConvertido = z.infer<typeof dadosDePotencialConvertidoSchema>;

/**
 * Reativação confirmada: o status oficial de uma consultora em acompanhamento mudou para um dos status ativos
 * da unidade (tela 04; docs/adr/0025-reativacao-confirmada-pelo-status-oficial.md). É o sinal para as metas e o
 * painel. Não confundir com `consultora.reativada`, que é o DESARQUIVAMENTO do cadastro. Só ids, status e data.
 */
export const EVENTOS_DE_REATIVACAO = {
  confirmada: 'reativacao.confirmada',
} as const;
export type TipoDeEventoDeReativacao = (typeof EVENTOS_DE_REATIVACAO)[keyof typeof EVENTOS_DE_REATIVACAO];

export const dadosDeReativacaoConfirmadaSchema = z.object({
  acompanhamentoId: z.uuid(),
  consultoraId: z.uuid(),
  /** O status oficial que confirmou (ex.: "A1"). */
  statusOficial: z.string(),
  reativadaEm: z.iso.datetime(),
});
export type DadosDeReativacaoConfirmada = z.infer<typeof dadosDeReativacaoConfirmadaSchema>;

// ---------------------------------------------------------------- pedidos de titulares (identidade e todos)

/**
 * Eliminação a pedido da titular (LGPD, art. 18; docs/adr/0032-pedidos-de-titulares.md).
 * - `titular.eliminacao_pedida` (identidade): a diretora registrou um pedido de eliminação ou uma oposição aceita.
 *   Cada serviço com dado de titular só anota a pendência; a manutenção dele anonimiza ou apaga (ADR 0029).
 * - `titular.eliminacao_concluida` (cada serviço): a parte dele terminou. A identidade marca o andamento do pedido
 *   com a origem do envelope e as contagens.
 * Só IDs e contagens: nenhum dado da pessoa trafega no barramento.
 */
export const EVENTOS_DE_TITULAR = {
  eliminacaoPedida: 'titular.eliminacao_pedida',
  eliminacaoConcluida: 'titular.eliminacao_concluida',
} as const;
export type TipoDeEventoDeTitular = (typeof EVENTOS_DE_TITULAR)[keyof typeof EVENTOS_DE_TITULAR];

export const dadosDeEliminacaoPedidaSchema = z.object({
  pedidoId: z.uuid(),
  /**
   * O protocolo do pedido. Vai na chave do registro de exclusões de cada serviço, com o nome do serviço: a regravação
   * depois de uma falha cai na mesma chave e é reconhecida como repetição (ADR 0032).
   */
  protocolo: protocoloSchema,
  /** O tipo do pedido que elimina: vai para o registro de exclusões como motivo. */
  motivo: z.enum(['eliminacao', 'oposicao']),
  pessoa: pessoaNoRegistroSchema,
});
export type DadosDeEliminacaoPedida = z.infer<typeof dadosDeEliminacaoPedidaSchema>;

export const dadosDeEliminacaoConcluidaSchema = z.object({
  pedidoId: z.uuid(),
  anonimizados: z.number().int().nonnegative(),
  apagados: z.number().int().nonnegative(),
});
export type DadosDeEliminacaoConcluida = z.infer<typeof dadosDeEliminacaoConcluidaSchema>;
