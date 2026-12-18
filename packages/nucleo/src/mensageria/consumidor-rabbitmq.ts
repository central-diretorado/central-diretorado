/**
 * Consumo de eventos do RabbitMQ, com confirmação manual (docs/arquitetura/eventos.md, "Consumo").
 *
 * Para cada mensagem da fila do serviço:
 *   1. valida o envelope (`envelopeDeEventoSchema`), acha o tratador do tipo e confere a versão;
 *   2. confere QUEM publicou: o `user-id` da mensagem tem de ser o usuário de um dos serviços que publicam o evento, e
 *      a `origem` do envelope, a mesma. O RabbitMQ recusa a publicação cujo `user-id` não é o do login de quem
 *      publica, então um serviço não consegue se passar por outro (ex.: só a identidade pede eliminação);
 *   3. valida os `dados` com o schema do tipo;
 *   4. abre a transação COM A UNIDADE DO ENVELOPE (`naUnidade`, sob o RLS) e grava o efeito junto com o registro de
 *      "já processado" (`OutboxInbox.processInTransaction`): efeito exatamente uma vez no banco;
 *   5. confirma (ack) só depois do commit.
 *
 * O que não dá certo:
 *   - envelope, tipo, versão, publicador ou dados inválidos, e erro do banco que não passa sozinho (ex.: violação de
 *     restrição): rejeita sem devolver, e a fila manda a mensagem para a fila de mortos (`<serviço>.eventos.dlq`);
 *   - banco fora do ar, conexão que caiu ou registro imutável indisponível: espera e devolve a mensagem à fila, para
 *     tentar de novo. Com prefetch 1, o consumo para enquanto não volta.
 *
 * O serviço NÃO declara filas: a topologia vem da infraestrutura (infra/rabbitmq/definicoes.json), e o usuário do
 * serviço só lê a própria fila.
 */
import { setTimeout as esperar } from 'node:timers/promises';
import { envelopeDeEventoSchema, type EnvelopeDeEvento, type Servico, type z } from '@central/contratos';
import { type BeforeApplicationShutdown, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { OutboxInbox } from '@nestjs/outbox';
import amqp, { type AmqpConnectionManager, type ChannelWrapper } from 'amqp-connection-manager';
import type { ConsumeMessage } from 'amqplib';
import type { Banco, Transacao } from '../banco/banco.js';
import { extrairErroDoBanco } from '../erros/erro-do-banco.js';
import { descreverErroParaLog } from '../erros/filtro-de-erros.js';
import { ErroDoRegistroImutavel } from '../registro-imutavel/registro-imutavel.js';

/** Quem aparece como autor das gravações feitas por um evento (`app.usuario_nome` e `app.usuario_papel`). */
export const AUTOR_DOS_EVENTOS = { nome: 'Consumidor de eventos', papel: 'eventos' } as const;

export interface TratadorDeEvento<D = unknown> {
  /** Tipo do evento (= routing key), ex.: `titular.eliminacao_pedida`. */
  tipo: string;
  /** Versões de `dados` que o tratador entende. Outra versão vai para a fila de mortos. */
  versoes: readonly number[];
  /**
   * Quem publica este tipo: o usuário do RabbitMQ e a `origem` do envelope têm de ser o mesmo serviço, e ele tem de
   * estar aqui. Uma lista quando o evento sai de mais de um serviço (ex.: `titular.eliminacao_concluida`).
   */
  publicador: Servico | readonly Servico[];
  dados: z.ZodType<D>;
  /** Roda dentro da transação da unidade do envelope. Erro aqui desfaz tudo, inclusive o "já processado". */
  tratar(tx: Transacao, envelope: EnvelopeDeEvento<D>): Promise<void>;
}

function publicadoresDe(tratador: TratadorDeEvento): readonly string[] {
  return typeof tratador.publicador === 'string' ? [tratador.publicador] : tratador.publicador;
}

/** Ajuda o TypeScript a ligar o schema dos dados ao tipo do envelope do tratador. */
export function definirTratador<D>(tratador: TratadorDeEvento<D>): TratadorDeEvento<D> {
  return tratador;
}

export interface OpcoesDoConsumidor {
  /** amqp(s)://usuario:senha@host:5672/central — usuário do serviço, que só lê a fila dele. */
  url: string;
  /** Fila do serviço, ex.: `equipe.eventos`. */
  fila: string;
  /** Nome do consumidor no registro de "já processado" (nest_outbox.inbox). */
  consumidor: string;
  banco: Pick<Banco, 'naUnidade'>;
  caixaDeEntrada: Pick<OutboxInbox, 'processInTransaction'>;
  tratadores: readonly TratadorDeEvento[];
  /** Mensagens entregues e ainda não confirmadas. Padrão 1: uma por vez, e o consumo para se o banco cair. */
  prefetch?: number;
  /** Espera antes de devolver à fila uma mensagem que falhou por erro passageiro. */
  esperaAntesDeDevolverMs?: number;
}

/** O que acontece com a mensagem: confirmada (processada ou repetida), rejeitada para a fila de mortos ou adiada. */
export type Desfecho = 'processada' | 'repetida' | 'recusada' | 'adiada';

/**
 * Registrado como provedor do Nest, começa a consumir na partida e para no desligamento:
 * - começa no `onApplicationBootstrap`, depois do dos módulos globais. O `BancoModule` é global e faz ali a
 *   verificação de partida do banco: se ela recusar o banco, nenhuma mensagem é tratada;
 * - para no `beforeApplicationShutdown`, antes de o pool do banco fechar (`onApplicationShutdown`).
 */
export class ConsumidorRabbitMq implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger('Mensageria');
  private readonly tratadores: ReadonlyMap<string, TratadorDeEvento>;
  private readonly emAndamento = new Set<Promise<void>>();
  private readonly aoFechar = new AbortController();
  private conexao: AmqpConnectionManager | undefined;
  private canal: ChannelWrapper | undefined;

  constructor(private readonly opcoes: OpcoesDoConsumidor) {
    this.tratadores = new Map(opcoes.tratadores.map((t) => [t.tipo, t]));
  }

  onApplicationBootstrap(): void {
    this.iniciar();
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.fechar();
  }

  /** Conecta e começa a consumir. Sem broker, a biblioteca tenta de novo a cada 5 s, sem derrubar o serviço. */
  iniciar(): void {
    const { fila, prefetch = 1 } = this.opcoes;
    this.conexao = amqp.connect([this.opcoes.url], { heartbeatIntervalInSeconds: 15, reconnectTimeInSeconds: 5 });
    this.canal = this.conexao.createChannel({
      name: `consumidor-${fila}`,
      // Canal só de consumo: não publica, então não precisa de confirmação.
      confirm: false,
      // O prefetch vai na preparação do canal, que a biblioteca espera e cujo erro ela emite como 'error'. Pela opção
      // `prefetch` do consume, ela não espera a resposta do broker: se o canal fecha antes (ex.: o serviço desliga
      // logo depois de subir), fica uma rejeição sem tratamento.
      setup: async (canal: { prefetch(quantidade: number): Promise<unknown> }) => {
        await canal.prefetch(prefetch);
      },
    });
    // Sem ouvinte, o 'error' do canal derruba o processo (ex.: a fila não existe). Aqui só registra: a biblioteca
    // refaz o canal e o consumo na próxima conexão.
    this.canal.on('error', (erro: unknown) => {
      this.logger.warn('Falha no canal do RabbitMQ', { fila, ...descreverErroParaLog(erro) });
    });
    this.canal
      .consume(fila, (mensagem) => this.aoReceber(mensagem), { noAck: false })
      .catch((erro: unknown) => {
        this.logger.warn('Falha ao começar a consumir', { fila, ...descreverErroParaLog(erro) });
      });
  }

  /** Para de receber, espera as mensagens em andamento e fecha. As não confirmadas voltam para a fila. */
  async fechar(): Promise<void> {
    this.aoFechar.abort();
    await this.canal?.cancelAll().catch(() => undefined);
    await Promise.allSettled(this.emAndamento);
    await this.canal?.close().catch(() => undefined);
    await this.conexao?.close().catch(() => undefined);
  }

  /** Decide o desfecho de uma mensagem. Nunca lança: todo erro vira 'recusada' ou 'adiada'. */
  async processar(conteudo: Buffer, publicadoPor: string | undefined): Promise<Desfecho> {
    let envelope: EnvelopeDeEvento;
    try {
      envelope = envelopeDeEventoSchema.parse(JSON.parse(conteudo.toString('utf8')));
    } catch {
      return this.recusar('envelope inválido');
    }
    const tratador = this.tratadores.get(envelope.tipo);
    if (!tratador) return this.recusar('tipo sem tratador', envelope);
    if (!tratador.versoes.includes(envelope.versao)) return this.recusar('versão desconhecida', envelope);
    if (publicadoPor !== envelope.origem || !publicadoresDe(tratador).includes(envelope.origem)) {
      return this.recusar('publicador não autorizado', envelope);
    }
    const dados = tratador.dados.safeParse(envelope.dados);
    if (!dados.success) return this.recusar('dados inválidos', envelope);

    try {
      const resultado = await this.opcoes.banco.naUnidade(
        { unidadeId: envelope.unidadeId, usuarioId: '', ...AUTOR_DOS_EVENTOS },
        async (tx) =>
          this.opcoes.caixaDeEntrada.processInTransaction(tx, this.opcoes.consumidor, envelope.id, () =>
            tratador.tratar(tx, { ...envelope, dados: dados.data }),
          ),
      );
      return resultado.duplicate ? 'repetida' : 'processada';
    } catch (erro) {
      const contexto = {
        fila: this.opcoes.fila,
        id: envelope.id,
        tipo: envelope.tipo,
        erro: descreverErroParaLog(erro),
      };
      if (ehErroPassageiro(erro)) {
        this.logger.warn('Evento adiado: o banco ou o registro imutável não respondeu', contexto);
        return 'adiada';
      }
      this.logger.error('Evento recusado: falha ao tratar', contexto);
      return 'recusada';
    }
  }

  private aoReceber(mensagem: ConsumeMessage): void {
    const tarefa = this.processar(mensagem.content, mensagem.properties.userId as string | undefined)
      .then((desfecho) =>
        concluirMensagem(this.canal!, mensagem, desfecho, {
          esperaMs: this.opcoes.esperaAntesDeDevolverMs ?? 5_000,
          aoFechar: this.aoFechar.signal,
        }),
      )
      .catch((erro: unknown) => {
        // ack/nack num canal que caiu: o broker devolve a mensagem à fila sozinho.
        this.logger.warn('Falha ao confirmar a mensagem', { fila: this.opcoes.fila, ...descreverErroParaLog(erro) });
      })
      .finally(() => this.emAndamento.delete(tarefa));
    this.emAndamento.add(tarefa);
  }

  private recusar(motivo: string, envelope?: EnvelopeDeEvento): Desfecho {
    // Só identificadores do evento: os dados nunca vão para o log.
    this.logger.warn('Evento recusado', {
      fila: this.opcoes.fila,
      motivo,
      ...(envelope ? { id: envelope.id, tipo: envelope.tipo, versao: envelope.versao, origem: envelope.origem } : {}),
    });
    return 'recusada';
  }
}

/**
 * Confirma ou rejeita a mensagem conforme o desfecho:
 * - processada ou repetida: ack;
 * - recusada: nack sem devolver, e a fila manda para a fila de mortos;
 * - adiada: espera e devolve à fila (nack com requeue). Se o serviço está fechando, não devolve: o canal fecha e o
 *   broker devolve a mensagem sozinho.
 */
export async function concluirMensagem(
  canal: Pick<ChannelWrapper, 'ack' | 'nack'>,
  mensagem: ConsumeMessage,
  desfecho: Desfecho,
  { esperaMs, aoFechar }: { esperaMs: number; aoFechar: AbortSignal },
): Promise<void> {
  if (desfecho === 'processada' || desfecho === 'repetida') return canal.ack(mensagem);
  if (desfecho === 'recusada') return canal.nack(mensagem, false, false);
  await esperar(esperaMs, undefined, { signal: aoFechar }).catch(() => undefined);
  if (!aoFechar.aborted) canal.nack(mensagem, false, true);
}

/** SQLSTATE que passa sozinho: conexão (08), banco reiniciando (57P01 a 57P03), conexões esgotadas, conflito. */
const SQLSTATE_PASSAGEIRO = /^(08[0-9A-Z]{3}|57P0[1-3]|53300|40001|40P01)$/;
const ERROS_DE_REDE = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);
/** Mensagens do node-postgres quando a conexão cai ou não abre (não têm SQLSTATE). */
const QUEDA_DO_PG = /^(Connection terminated|timeout exceeded when trying to connect)/;

/**
 * Erro que tende a passar sozinho (banco fora do ar, conexão que caiu, registro imutável sem resposta ou com erro 5xx
 * ou 429): vale tentar de novo depois. A recusa do registro (403, 412) não passa sozinha.
 */
export function ehErroPassageiro(erro: unknown): boolean {
  if (erro instanceof ErroDoRegistroImutavel) return erro.passageiro;
  const doBanco = extrairErroDoBanco(erro);
  if (doBanco) return SQLSTATE_PASSAGEIRO.test(doBanco.codigo);
  let atual: unknown = erro;
  for (let profundidade = 0; profundidade < 5 && typeof atual === 'object' && atual !== null; profundidade++) {
    const { code, message, cause } = atual as { code?: unknown; message?: unknown; cause?: unknown };
    if (typeof code === 'string' && ERROS_DE_REDE.has(code)) return true;
    if (typeof message === 'string' && QUEDA_DO_PG.test(message)) return true;
    atual = cause;
  }
  return false;
}
