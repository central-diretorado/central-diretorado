/**
 * Rotina de manutenção do serviço de IDENTIDADE (ADR 0029 e ADR 0032), com o papel identidade_manutencao, sujeito ao
 * RLS. Uso: npm run manutencao:reter -w @central/identidade   (lê BANCO_URL_MANUTENCAO)
 * Em produção, a plataforma agenda o comando a cada 15 minutos (docs/guias/deploy.md).
 *
 * Tarefa: apagar o registro de acesso (copiado das sessões na eliminação da conta) 6 meses depois do fim de cada
 * sessão. O Marco Civil da Internet (art. 15) pede que fique pelo menos esse tempo; depois dele, não há base para
 * guardar. Sem registro imutável: o prazo é a regra, e a rotina apaga de novo o que um backup restaurado trouxer.
 */
import { rodarManutencaoPelaLinhaDeComando, type TarefaDeManutencao } from '@central/nucleo/banco';
import { and, eq, lt, sql } from 'drizzle-orm';
import * as esquema from '../banco/esquema.js';
import { registroDeAcesso } from '../titulares/titulares.schema.js';

/** Quanto tempo o registro de acesso fica depois do fim da sessão (Marco Civil, art. 15). */
export const MESES_DO_REGISTRO_DE_ACESSO = 6;

export const tarefaDoRegistroDeAcesso: TarefaDeManutencao = {
  nome: 'registro_de_acesso_vencido',
  async executar(tx, unidadeId) {
    const resultado = await tx
      .delete(registroDeAcesso)
      .where(
        and(
          eq(registroDeAcesso.unidadeId, unidadeId),
          lt(registroDeAcesso.fim, sql`now() - make_interval(months => ${MESES_DO_REGISTRO_DE_ACESSO})`),
        ),
      );
    return resultado.rowCount ?? 0;
  },
};

export const TAREFAS_DA_MANUTENCAO: readonly TarefaDeManutencao[] = [tarefaDoRegistroDeAcesso];

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await rodarManutencaoPelaLinhaDeComando({
    nomeDaAplicacao: 'identidade-manutencao',
    esquema,
    tarefas: TAREFAS_DA_MANUTENCAO,
  });
}
