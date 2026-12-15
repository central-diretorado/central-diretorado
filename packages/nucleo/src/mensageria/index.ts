export {
  AUTOR_DOS_EVENTOS,
  ConsumidorRabbitMq,
  definirTratador,
  ehErroPassageiro,
  type Desfecho,
  type OpcoesDoConsumidor,
  type TratadorDeEvento,
} from './consumidor-rabbitmq.js';
export { tratadorDaEliminacaoPedida } from './eliminacao-pedida.js';
export {
  montarEnvelope,
  type OpcoesDoTransporteRabbitMq,
  TransporteRabbitMq,
  TROCA_DE_EVENTOS,
} from './transporte-rabbitmq.js';
