/**
 * Regras da eliminação a pedido da titular no serviço de DESENVOLVIMENTO (ADR 0032, tabela "O que acontece"). O resto
 * (histórico, mensagens mortas, registro de exclusões e o evento de conclusão) é igual nos três serviços e fica no
 * núcleo (`tarefaDeEliminacaoDeTitular`).
 *
 * Alcança os mesmos registros que a exportação (titulares.repository.ts), os da consultora:
 * - Registros de curso: as observações ficam vazias. Curso, status e datas ficam.
 * - Planos individuais: objetivo, observações e as observações de cada etapa ficam vazios. Trilha, datas e o que foi
 *   assistido e executado em cada etapa ficam.
 * Metas e marcos são da unidade e não têm dado da pessoa. O serviço não guarda nome de autor (só IDs): a conta removida
 * só aparece no histórico, que o núcleo limpa.
 */
import type { RegistroEliminado, RegrasDeEliminacao } from '@central/nucleo/banco';
import { and, eq, sql } from 'drizzle-orm';
import { registroDeCurso } from '../cursos/cursos.schema.js';
import { planoIndividual } from '../trilhas/trilhas.schema.js';

const como =
  (tabela: string) =>
  (linhas: { id: string }[]): RegistroEliminado[] =>
    linhas.map(({ id }) => ({ tabela, id }));

export const regrasDeEliminacaoDoDesenvolvimento: RegrasDeEliminacao = {
  async eliminar(tx, pendencia) {
    const { unidadeId, pessoa } = pendencia;
    if (!pessoa.consultoraId) return { anonimizados: [], apagados: [] };

    const registros = await tx
      .update(registroDeCurso)
      .set({ observacoes: null })
      .where(and(eq(registroDeCurso.unidadeId, unidadeId), eq(registroDeCurso.consultoraId, pessoa.consultoraId)))
      .returning({ id: registroDeCurso.id });

    // Cada etapa do plano é um objeto da lista JSON: só a chave `observacoes` vira null, na mesma posição.
    const planos = await tx
      .update(planoIndividual)
      .set({
        objetivo: null,
        observacoes: null,
        etapas: sql`(select coalesce(jsonb_agg(etapa || '{"observacoes": null}'::jsonb order by posicao), '[]'::jsonb)
                       from jsonb_array_elements(${planoIndividual.etapas}) with ordinality as lista (etapa, posicao))`,
      })
      .where(and(eq(planoIndividual.unidadeId, unidadeId), eq(planoIndividual.consultoraId, pessoa.consultoraId)))
      .returning({ id: planoIndividual.id });

    return {
      anonimizados: [...como('registro_de_curso')(registros), ...como('plano_individual')(planos)],
      apagados: [],
    };
  },
};
