/**
 * Rotina de manutenção do serviço de DESENVOLVIMENTO (ADR 0029 e ADR 0032), com o papel desenvolvimento_manutencao,
 * sujeito ao RLS.
 * Uso: npm run manutencao:reter -w @central/desenvolvimento   (lê BANCO_URL_MANUTENCAO e REGISTRO_*)
 * Em produção, a plataforma agenda o comando a cada 15 minutos (docs/guias/deploy.md).
 *
 * Tarefas: a eliminação a pedido da titular (as pendências anotadas pelo consumidor de titular.eliminacao_pedida). A
 * retenção por prazo do ADR 0029 entra depois.
 */
import {
  type RecursosDaManutencao,
  rodarManutencaoPelaLinhaDeComando,
  type TarefaDeManutencao,
  tarefaDeEliminacaoDeTitular,
} from '@central/nucleo/banco';
import * as esquema from '../banco/esquema.js';
import { regrasDeEliminacaoDoDesenvolvimento } from './eliminacao.js';

export function tarefasDaManutencao({ caixaDeSaida, registro }: RecursosDaManutencao): readonly TarefaDeManutencao[] {
  if (!registro)
    throw new Error('A manutenção do desenvolvimento precisa do registro imutável (registro de exclusões).');
  return [
    tarefaDeEliminacaoDeTitular({
      servico: 'desenvolvimento',
      regras: regrasDeEliminacaoDoDesenvolvimento,
      registro,
      caixaDeSaida,
    }),
  ];
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await rodarManutencaoPelaLinhaDeComando({
    nomeDaAplicacao: 'desenvolvimento-manutencao',
    esquema,
    tarefas: tarefasDaManutencao,
    registroImutavel: true,
  });
}
