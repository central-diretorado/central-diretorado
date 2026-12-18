/**
 * Restauração de backup (ADR 0032, "Backups"; docs/guias/deploy.md): refaz as eliminações da lista de pedidos
 * atendidos, que fica fora dos bancos (registro imutável) justamente para sobreviver à restauração.
 *
 * Para cada entrada "aceito" gravada a partir de `desde`, numa transação na unidade do pedido:
 * 1. se o pedido sumiu (a identidade voltou a antes dele), recria-o, em andamento;
 * 2. se a conta ainda é desta unidade, elimina-a como no registro do pedido (sessões para o registro de acesso e a
 *    conta apagada, ou só o vínculo se ela também é de outra unidade) e anota o andamento da identidade;
 * 3. publica de novo `titular.eliminacao_pedida` pela caixa de saída: a equipe, a execução e o desenvolvimento anotam a
 *    pendência e a manutenção de cada um elimina e conclui de novo. Quem já tinha eliminado repete sem mudar nada (o
 *    registro de exclusões e o andamento reconhecem a repetição).
 *
 * Todo pedido "aceito", tenha ou não o "concluído": se o commit do pedido falhou depois da gravação, a entrada fica sem
 * pedido, e a restauração elimina os dados dessa pessoa também, que é o que a diretora pediu. Rodar de novo não faz mal.
 */
import { randomUUID } from 'node:crypto';
import {
  type CargaDeEvento,
  type DadosDeEliminacaoPedida,
  EVENTOS_DE_TITULAR,
  protocoloSchema,
  TIPOS_DE_PEDIDO_QUE_ELIMINAM,
  z,
} from '@central/contratos';
import type { Banco, ContextoDaUnidade } from '@central/nucleo/banco';
import { descreverErroParaLog } from '@central/nucleo/erros';
import type { RegistroImutavel } from '@central/nucleo/registro-imutavel';
import { Logger } from '@nestjs/common';
import type { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { VERSAO_DOS_EVENTOS_DE_TITULAR } from './eventos-de-titular.js';
import { type PedidoAceito, REGISTRADO_PELA_RESTAURACAO, type TitularesRepository } from './titulares.repository.js';

/** Margem antes da data do backup: o pedido gravado enquanto o backup corria também é refeito. */
export const MARGEM_DA_RESTAURACAO_MS = 24 * 60 * 60 * 1_000;

/** Quem aparece como autor das transações da restauração (sem usuário: é um comando). */
const AUTOR_DA_RESTAURACAO = { nome: 'Restauração de backup', papel: 'manutencao' } as const;

const idOuNulo = z.uuid().nullable();

/** A entrada "aceito" como `TitularesService.gravarAceite` grava. A "concluído" e o que fugir disso ficam de fora. */
const entradaAceitaSchema = z.object({
  fase: z.literal('aceito'),
  protocolo: protocoloSchema,
  pedidoId: z.uuid(),
  tipo: z.enum(TIPOS_DE_PEDIDO_QUE_ELIMINAM),
  unidadeId: z.uuid(),
  consultoraId: idOuNulo,
  potencialId: idOuNulo,
  clienteId: idOuNulo,
  contaId: idOuNulo,
  aceitoEm: z.iso.datetime({ offset: true }),
});

export interface OpcoesDaRestauracao {
  banco: Banco;
  titulares: TitularesRepository;
  caixaDeSaida: PostgresOutboxStore;
  registro: RegistroImutavel;
  /** A data do backup restaurado. */
  desde: Date;
}

export interface ResumoDaRestauracao {
  /** Entradas "aceito" lidas. */
  pedidos: number;
  pedidosRecriados: number;
  contasEliminadas: number;
  /** Entradas que não puderam ser refeitas (vão para o log, com a chave). */
  falhas: number;
}

export async function restaurarPedidosAtendidos(opcoes: OpcoesDaRestauracao): Promise<ResumoDaRestauracao> {
  const logger = new Logger('Restauracao');
  const resumo: ResumoDaRestauracao = { pedidos: 0, pedidosRecriados: 0, contasEliminadas: 0, falhas: 0 };
  const desde = new Date(opcoes.desde.getTime() - MARGEM_DA_RESTAURACAO_MS);

  for await (const gravado of opcoes.registro.listar('pedidos-atendidos', desde)) {
    if (gravado.conteudo['fase'] !== 'aceito') continue;
    resumo.pedidos += 1;
    const entrada = entradaAceitaSchema.safeParse(gravado.conteudo);
    if (!entrada.success) {
      resumo.falhas += 1;
      logger.error('Entrada da lista de pedidos atendidos fora do formato', { chave: gravado.chave });
      continue;
    }
    const { unidadeId, consultoraId, potencialId, clienteId, contaId, ...demais } = entrada.data;
    const pedido: PedidoAceito = {
      pedidoId: demais.pedidoId,
      protocolo: demais.protocolo,
      tipo: demais.tipo,
      pessoa: { consultoraId, potencialId, clienteId, contaId },
      aceitoEm: new Date(demais.aceitoEm),
    };
    try {
      const feito = await refazer(opcoes, unidadeId, pedido);
      if (feito.recriado) resumo.pedidosRecriados += 1;
      if (feito.contaEliminada) resumo.contasEliminadas += 1;
    } catch (erro) {
      resumo.falhas += 1;
      logger.error('Falha ao refazer um pedido atendido', {
        pedidoId: pedido.pedidoId,
        unidadeId,
        erro: descreverErroParaLog(erro),
      });
    }
  }

  logger.log('Restauração dos pedidos atendidos concluída', { ...resumo });
  return resumo;
}

async function refazer(
  opcoes: OpcoesDaRestauracao,
  unidadeId: string,
  pedido: PedidoAceito,
): Promise<{ recriado: boolean; contaEliminada: boolean }> {
  const contexto: ContextoDaUnidade = { unidadeId, usuarioId: REGISTRADO_PELA_RESTAURACAO, ...AUTOR_DA_RESTAURACAO };
  return opcoes.banco.naUnidade(contexto, async (tx) => {
    const recriado = await opcoes.titulares.recriarPedido(tx, unidadeId, pedido);
    const contaId = pedido.pessoa.contaId;
    let contaEliminada = false;
    if (contaId && (await opcoes.titulares.contaEhDaUnidade(tx, unidadeId, contaId))) {
      const eliminacao = await opcoes.titulares.eliminarConta(tx, unidadeId, pedido.pedidoId, contaId);
      contaEliminada = true;
      await opcoes.titulares.anotarAndamento(tx, unidadeId, pedido.pedidoId, 'identidade', {
        anonimizados: 0,
        apagados: eliminacao.apagados,
      });
    } else if (recriado) {
      // A conta já tinha saído (ou o pedido não tinha conta): a parte da identidade conclui com zero.
      await opcoes.titulares.anotarAndamento(tx, unidadeId, pedido.pedidoId, 'identidade', {
        anonimizados: 0,
        apagados: 0,
      });
    }

    const carga: CargaDeEvento<DadosDeEliminacaoPedida> = {
      versao: VERSAO_DOS_EVENTOS_DE_TITULAR,
      unidadeId,
      dados: {
        pedidoId: pedido.pedidoId,
        protocolo: pedido.protocolo,
        motivo: pedido.tipo === 'oposicao' ? 'oposicao' : 'eliminacao',
        pessoa: pedido.pessoa,
      },
    };
    // ID novo: o consumidor descarta repetições pelo ID, e esta é uma entrega nova do mesmo pedido.
    const agora = Date.now();
    await opcoes.caixaDeSaida.add(tx, [
      {
        id: randomUUID(),
        topic: EVENTOS_DE_TITULAR.eliminacaoPedida,
        payload: carga,
        headers: {},
        key: pedido.pedidoId,
        createdAt: agora,
        availableAt: agora,
        attempts: 0,
        lastError: null,
      },
    ]);
    return { recriado, contaEliminada };
  });
}
