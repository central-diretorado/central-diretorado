/**
 * Rotina de manutenção do serviço de DESENVOLVIMENTO (ADR 0029 e ADR 0032), com o papel desenvolvimento_manutencao, sujeito ao RLS.
 * Uso: npm run manutencao:reter -w @central/desenvolvimento   (lê BANCO_URL_MANUTENCAO)
 * Em produção, a plataforma agenda o comando a cada 15 minutos (docs/guias/deploy.md).
 *
 * Por enquanto ela só confere a segurança do banco e percorre as unidades com dados: as tarefas (anonimização a
 * pedido da titular e por prazo) entram com os PRs seguintes do ADR 0032.
 */
import { type TarefaDeManutencao, rodarManutencaoPelaLinhaDeComando } from '@central/nucleo/banco';
import * as esquema from '../banco/esquema.js';

export const TAREFAS_DA_MANUTENCAO: readonly TarefaDeManutencao[] = [];

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await rodarManutencaoPelaLinhaDeComando({
    nomeDaAplicacao: 'desenvolvimento-manutencao',
    esquema,
    tarefas: TAREFAS_DA_MANUTENCAO,
  });
}
