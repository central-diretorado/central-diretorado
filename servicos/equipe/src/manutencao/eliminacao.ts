/**
 * Regras da eliminação a pedido da titular no serviço de EQUIPE (ADR 0032, tabela "O que acontece"). O resto (histórico,
 * mensagens mortas, registro de exclusões e o evento de conclusão) é igual nos três serviços e fica no núcleo
 * (`tarefaDeEliminacaoDeTitular`).
 *
 * Alcança os mesmos registros que a exportação (titulares.repository.ts): a consultora pelo ID ou pela conta ligada a
 * ela, os acompanhamentos de reativação e os contatos dela, e o potencial pelo ID ou o que virou essa consultora.
 * - Consultora: anonimizada. O nome vira fixo; código MK, telefone, e-mail, observações e a conta ficam vazios.
 * - Reativação: observações, próxima ação e respostas ficam vazias; o motivo do encerramento, que a tabela exige no
 *   acompanhamento encerrado, vira um texto fixo.
 * - Potencial: apagado com os contatos. O que virou consultora é anonimizado (exceção ao ADR 0029: apagar mudaria os
 *   inícios do mês): saem o nome, os contatos, as observações e as respostas; ficam datas, etapas e o vínculo.
 * - Conta removida: o nome de autor dos contatos que ela registrou vira "Conta removida", com o ID mantido.
 */
import { AUTOR_DE_CONTA_REMOVIDA, type RegistroEliminado, type RegrasDeEliminacao } from '@central/nucleo/banco';
import { and, eq, inArray, isNotNull, isNull, ne, or, type SQL, sql } from 'drizzle-orm';
import { consultora } from '../consultoras/consultoras.schema.js';
import { interacaoPotencial, potencial } from '../potenciais/potenciais.schema.js';
import { acompanhamentoReativacao, interacaoReativacao } from '../reativacao/reativacao.schema.js';

export const NOME_DE_CONSULTORA_ANONIMIZADA = 'Consultora anonimizada';
export const NOME_DE_POTENCIAL_ANONIMIZADO = 'Potencial anonimizado';
/** O motivo do encerramento da reativação é obrigatório no acompanhamento encerrado: vira este texto. */
export const TEXTO_REMOVIDO = 'Removido a pedido da titular';

const como =
  (tabela: string) =>
  (linhas: { id: string }[]): RegistroEliminado[] =>
    linhas.map(({ id }) => ({ tabela, id }));

export const regrasDeEliminacaoDaEquipe: RegrasDeEliminacao = {
  async eliminar(tx, pendencia) {
    const { unidadeId, pessoa } = pendencia;
    const anonimizados: RegistroEliminado[] = [];
    const apagados: RegistroEliminado[] = [];

    // Consultora: pelo ID ou pela conta ligada a ela.
    const daConsultora: SQL[] = [];
    if (pessoa.consultoraId) daConsultora.push(eq(consultora.id, pessoa.consultoraId));
    if (pessoa.contaId) daConsultora.push(eq(consultora.usuarioId, pessoa.contaId));
    const consultoras =
      daConsultora.length === 0
        ? []
        : await tx
            .update(consultora)
            .set({
              nome: NOME_DE_CONSULTORA_ANONIMIZADA,
              codigoMk: null,
              telefone: null,
              email: null,
              observacoes: null,
              usuarioId: null,
            })
            .where(and(eq(consultora.unidadeId, unidadeId), or(...daConsultora)))
            .returning({ id: consultora.id });
    anonimizados.push(...como('consultora')(consultoras));
    const idsDasConsultoras = consultoras.map(({ id }) => id);

    if (idsDasConsultoras.length > 0) {
      const acompanhamentos = await tx
        .update(acompanhamentoReativacao)
        .set({
          observacoes: null,
          proximaAcao: null,
          motivoDoEncerramento: sql`case when ${acompanhamentoReativacao.motivoDoEncerramento} is null then null else ${TEXTO_REMOVIDO} end`,
        })
        .where(
          and(
            eq(acompanhamentoReativacao.unidadeId, unidadeId),
            inArray(acompanhamentoReativacao.consultoraId, idsDasConsultoras),
          ),
        )
        .returning({ id: acompanhamentoReativacao.id });
      anonimizados.push(...como('acompanhamento_reativacao')(acompanhamentos));
      if (acompanhamentos.length > 0) {
        const contatos = await tx
          .update(interacaoReativacao)
          .set({ resposta: null, proximaAcao: null })
          .where(
            and(
              eq(interacaoReativacao.unidadeId, unidadeId),
              inArray(
                interacaoReativacao.acompanhamentoId,
                acompanhamentos.map(({ id }) => id),
              ),
            ),
          )
          .returning({ id: interacaoReativacao.id });
        anonimizados.push(...como('interacao_reativacao')(contatos));
      }
    }

    // Potencial: pelo ID ou o que virou uma dessas consultoras.
    const doPotencial: SQL[] = [];
    if (pessoa.potencialId) doPotencial.push(eq(potencial.id, pessoa.potencialId));
    if (idsDasConsultoras.length > 0) doPotencial.push(inArray(potencial.consultoraId, idsDasConsultoras));
    if (doPotencial.length > 0) {
      const doPotencialNaUnidade = and(eq(potencial.unidadeId, unidadeId), or(...doPotencial));
      const convertidos = await tx
        .update(potencial)
        .set({ nome: NOME_DE_POTENCIAL_ANONIMIZADO, telefone: null, email: null, observacoes: null, proximaAcao: null })
        .where(and(doPotencialNaUnidade, isNotNull(potencial.consultoraId)))
        .returning({ id: potencial.id });
      anonimizados.push(...como('potencial')(convertidos));
      if (convertidos.length > 0) {
        const contatos = await tx
          .update(interacaoPotencial)
          .set({ resposta: null, proximaAcao: null })
          .where(
            and(
              eq(interacaoPotencial.unidadeId, unidadeId),
              inArray(
                interacaoPotencial.potencialId,
                convertidos.map(({ id }) => id),
              ),
            ),
          )
          .returning({ id: interacaoPotencial.id });
        anonimizados.push(...como('interacao_potencial')(contatos));
      }

      const aApagar = await tx
        .select({ id: potencial.id })
        .from(potencial)
        .where(and(doPotencialNaUnidade, isNull(potencial.consultoraId)));
      if (aApagar.length > 0) {
        const ids = aApagar.map(({ id }) => id);
        // Os contatos antes: a chave estrangeira é restrict.
        const contatos = await tx
          .delete(interacaoPotencial)
          .where(and(eq(interacaoPotencial.unidadeId, unidadeId), inArray(interacaoPotencial.potencialId, ids)))
          .returning({ id: interacaoPotencial.id });
        apagados.push(...como('interacao_potencial')(contatos));
        const potenciais = await tx
          .delete(potencial)
          .where(and(eq(potencial.unidadeId, unidadeId), inArray(potencial.id, ids)))
          .returning({ id: potencial.id });
        apagados.push(...como('potencial')(potenciais));
      }
    }

    // Conta removida: o nome de autor dos contatos que ela registrou. O ID fica.
    if (pessoa.contaId) {
      await tx
        .update(interacaoPotencial)
        .set({ registradaPorNome: AUTOR_DE_CONTA_REMOVIDA })
        .where(
          and(
            eq(interacaoPotencial.unidadeId, unidadeId),
            eq(interacaoPotencial.registradaPor, pessoa.contaId),
            ne(interacaoPotencial.registradaPorNome, AUTOR_DE_CONTA_REMOVIDA),
          ),
        );
      await tx
        .update(interacaoReativacao)
        .set({ registradaPorNome: AUTOR_DE_CONTA_REMOVIDA })
        .where(
          and(
            eq(interacaoReativacao.unidadeId, unidadeId),
            eq(interacaoReativacao.registradaPor, pessoa.contaId),
            ne(interacaoReativacao.registradaPorNome, AUTOR_DE_CONTA_REMOVIDA),
          ),
        );
    }

    return { anonimizados, apagados };
  },
};
