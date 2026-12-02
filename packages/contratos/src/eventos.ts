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
