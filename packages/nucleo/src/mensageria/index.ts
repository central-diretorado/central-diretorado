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
  ESPERA_DA_PRIMEIRA_LIMPEZA_MS,
  INTERVALO_DA_LIMPEZA_MS,
  LimpezaDaCaixaDeEntrada,
  type OpcoesDaLimpezaDaCaixaDeEntrada,
  RETENCAO_DA_CAIXA_DE_ENTRADA,
} from './limpeza-da-caixa-de-entrada.js';
export {
  montarEnvelope,
  type OpcoesDoTransporteRabbitMq,
  TransporteRabbitMq,
  TROCA_DE_EVENTOS,
} from './transporte-rabbitmq.js';
