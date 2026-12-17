import { Injectable } from '@nestjs/common';
import {
  type PedidoDeTitular,
  SERVICOS_COM_DADOS_DE_TITULAR,
  type SituacaoDoPedido,
  TIPOS_DE_PEDIDO_QUE_ELIMINAM,
  type TipoDePedido,
} from '@central/contratos';
import type { ContextoDaRequisicao } from '@central/nucleo/acesso';
import { Banco } from '@central/nucleo/banco';
import { desc, eq } from 'drizzle-orm';
import { pedidoDeTitular } from './titulares.schema.js';

/** Quantos pedidos a lista traz: os mais recentes. Uma unidade recebe poucos por ano. */
export const LIMITE_DA_LISTA_DE_PEDIDOS = 200;

type LinhaDoPedido = typeof pedidoDeTitular.$inferSelect;

@Injectable()
export class TitularesRepository {
  constructor(private readonly banco: Banco) {}

  /** Pedidos da unidade do contexto, do mais recente para o mais antigo. RLS e filtro por unidade. */
  listarPedidos(contexto: ContextoDaRequisicao): Promise<PedidoDeTitular[]> {
    return this.banco.naUnidade(contexto, async (tx) => {
      const linhas = await tx
        .select()
        .from(pedidoDeTitular)
        .where(eq(pedidoDeTitular.unidadeId, contexto.unidadeId))
        .orderBy(desc(pedidoDeTitular.recebidoEm))
        .limit(LIMITE_DA_LISTA_DE_PEDIDOS);
      return linhas.map(paraPedido);
    });
  }
}

/**
 * A linha no formato do contrato. O andamento de cada serviço só existe nos pedidos que eliminam; enquanto um serviço
 * não conclui, ele aparece sem data e com contagens zeradas.
 */
export function paraPedido(linha: LinhaDoPedido): PedidoDeTitular {
  const tipo = linha.tipo as TipoDePedido;
  return {
    id: linha.id,
    protocolo: linha.protocolo,
    tipo,
    pessoa: {
      consultoraId: linha.consultoraId,
      potencialId: linha.potencialId,
      clienteId: linha.clienteId,
      contaId: linha.contaId,
    },
    situacao: linha.situacao as SituacaoDoPedido,
    recebidoEm: linha.recebidoEm.toISOString(),
    prazoEm: linha.prazoEm,
    registradoPor: linha.registradoPor,
    andamento: TIPOS_DE_PEDIDO_QUE_ELIMINAM.includes(tipo)
      ? SERVICOS_COM_DADOS_DE_TITULAR.map((servico) => ({ servico, concluidoEm: null, anonimizados: 0, apagados: 0 }))
      : [],
    respondidoEm: linha.respondidoEm,
    respondidoPor: linha.respondidoPor,
  };
}
