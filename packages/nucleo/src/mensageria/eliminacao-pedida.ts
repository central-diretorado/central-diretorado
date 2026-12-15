/**
 * Tratador de `titular.eliminacao_pedida` (ADR 0032, passo 2 da eliminação), o mesmo em cada serviço com dado de
 * titular: só anota a pendência em `anonimizacao_pendente`, com o papel da aplicação. Quem anonimiza é a manutenção.
 */
import { dadosDeEliminacaoPedidaSchema, EVENTOS_DE_TITULAR } from '@central/contratos';
import { anotarAnonimizacaoPendente } from '../banco/anonimizacao-pendente.js';
import { definirTratador } from './consumidor-rabbitmq.js';

/** O pedido tem de apontar ao menos um cadastro: sem ID, não há o que anonimizar. */
const dadosComPessoa = dadosDeEliminacaoPedidaSchema.refine(
  (dados) => Object.values(dados.pessoa).some((id) => id !== null),
  { message: 'O pedido não aponta nenhum cadastro.' },
);

export function tratadorDaEliminacaoPedida() {
  return definirTratador({
    tipo: EVENTOS_DE_TITULAR.eliminacaoPedida,
    versoes: [1],
    // Só a identidade registra pedidos de titular: o RabbitMQ garante que o user-id é o do login de quem publicou.
    publicador: 'identidade',
    dados: dadosComPessoa,
    tratar: (tx, envelope) => anotarAnonimizacaoPendente(tx, envelope.unidadeId, envelope.dados),
  });
}
