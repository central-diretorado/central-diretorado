/**
 * Regras da eliminação a pedido da titular no serviço de EXECUÇÃO (ADR 0032, tabela "O que acontece"). O resto
 * (histórico, mensagens mortas, registro de exclusões e o evento de conclusão) é igual nos três serviços e fica no
 * núcleo (`tarefaDeEliminacaoDeTitular`).
 *
 * Alcança os mesmos registros que a exportação (titulares.repository.ts):
 * - Tarefas e compromissos ligados à consultora ou ao potencial, e as tarefas de que a consultora é a responsável:
 *   anonimizados. O título vira fixo; descrição, local e resultado ficam vazios. Estado, datas, responsáveis e o vínculo
 *   (só IDs) ficam.
 * - Passo a passo aplicado à pessoa: fica como está. Só guarda IDs, datas, o andamento e o motivo de uma lista fechada;
 *   as etapas são as tarefas, anonimizadas acima.
 * - Cliente: a ficha é anonimizada (nome fixo; telefone, e-mail, tipo de pele, necessidades, interesses e canal
 *   vazios). Os consentimentos de ofertas dela são apagados. As vendas e os recebimentos ficam, apontando para a ficha
 *   anonimizada: eles só guardam o `cliente_id`.
 * - Conta removida: o nome de quem registrou (consentimentos, vendas, cancelamentos, recebimentos e remoções) vira
 *   "Conta removida", com o ID mantido. O texto aceito nos consentimentos de outras clientes não muda: é a prova do
 *   que elas aceitaram (exceção do ADR 0032).
 */
import { AUTOR_DE_CONTA_REMOVIDA, type RegistroEliminado, type RegrasDeEliminacao } from '@central/nucleo/banco';
import { and, eq, ne, or, type SQL } from 'drizzle-orm';
import { compromisso } from '../agenda/agenda.schema.js';
import { cliente, consentimentoDeOfertas } from '../clientes/clientes.schema.js';
import { tarefa } from '../tarefas/tarefas.schema.js';
import { movimentoDaVenda, venda } from '../vendas/vendas.schema.js';

export const TITULO_DE_TAREFA_ANONIMIZADA = 'Tarefa anonimizada';
export const TITULO_DE_COMPROMISSO_ANONIMIZADO = 'Compromisso anonimizado';
export const NOME_DE_CLIENTE_ANONIMIZADA = 'Cliente anonimizada';

const como =
  (tabela: string) =>
  (linhas: { id: string }[]): RegistroEliminado[] =>
    linhas.map(({ id }) => ({ tabela, id }));

/** Vínculo com a consultora ou com o potencial, como na exportação. A conta de acesso não entra. */
function doVinculo(
  tabela: typeof tarefa | typeof compromisso,
  consultoraId: string | null,
  potencialId: string | null,
) {
  const vinculos: SQL[] = [];
  if (consultoraId) vinculos.push(and(eq(tabela.vinculoTipo, 'consultora'), eq(tabela.vinculoId, consultoraId)) as SQL);
  if (potencialId) vinculos.push(and(eq(tabela.vinculoTipo, 'potencial'), eq(tabela.vinculoId, potencialId)) as SQL);
  return vinculos.length > 0 ? or(...vinculos) : undefined;
}

export const regrasDeEliminacaoDaExecucao: RegrasDeEliminacao = {
  async eliminar(tx, pendencia) {
    const { unidadeId, pessoa } = pendencia;
    const anonimizados: RegistroEliminado[] = [];
    const apagados: RegistroEliminado[] = [];

    const vinculoDaTarefa = doVinculo(tarefa, pessoa.consultoraId, pessoa.potencialId);
    const daTarefa = [
      ...(vinculoDaTarefa ? [vinculoDaTarefa] : []),
      ...(pessoa.consultoraId ? [eq(tarefa.responsavelConsultoraId, pessoa.consultoraId)] : []),
    ];
    if (daTarefa.length > 0) {
      const tarefas = await tx
        .update(tarefa)
        .set({ titulo: TITULO_DE_TAREFA_ANONIMIZADA, descricao: null, resultado: null })
        .where(and(eq(tarefa.unidadeId, unidadeId), or(...daTarefa)))
        .returning({ id: tarefa.id });
      anonimizados.push(...como('tarefa')(tarefas));
    }

    const vinculoDoCompromisso = doVinculo(compromisso, pessoa.consultoraId, pessoa.potencialId);
    if (vinculoDoCompromisso) {
      const compromissos = await tx
        .update(compromisso)
        .set({ titulo: TITULO_DE_COMPROMISSO_ANONIMIZADO, local: null, descricao: null })
        .where(and(eq(compromisso.unidadeId, unidadeId), vinculoDoCompromisso))
        .returning({ id: compromisso.id });
      anonimizados.push(...como('compromisso')(compromissos));
    }

    if (pessoa.clienteId) {
      const fichas = await tx
        .update(cliente)
        .set({
          nome: NOME_DE_CLIENTE_ANONIMIZADA,
          telefone: null,
          email: null,
          tipoDePele: null,
          necessidades: [],
          interesses: [],
          canalPreferido: null,
        })
        .where(and(eq(cliente.unidadeId, unidadeId), eq(cliente.id, pessoa.clienteId)))
        .returning({ id: cliente.id });
      anonimizados.push(...como('cliente')(fichas));
      if (fichas.length > 0) {
        const consentimentos = await tx
          .delete(consentimentoDeOfertas)
          .where(
            and(
              eq(consentimentoDeOfertas.unidadeId, unidadeId),
              eq(consentimentoDeOfertas.clienteId, pessoa.clienteId),
            ),
          )
          .returning({ id: consentimentoDeOfertas.id });
        apagados.push(...como('consentimento_de_ofertas')(consentimentos));
      }
    }

    // Conta removida: o nome de quem registrou. O ID fica; o histórico da venda e do recebimento é limpo no núcleo.
    const contaId = pessoa.contaId;
    if (contaId) {
      const removida = AUTOR_DE_CONTA_REMOVIDA;
      await tx
        .update(consentimentoDeOfertas)
        .set({ registradoPorNome: removida })
        .where(
          and(
            eq(consentimentoDeOfertas.unidadeId, unidadeId),
            eq(consentimentoDeOfertas.registradoPor, contaId),
            ne(consentimentoDeOfertas.registradoPorNome, removida),
          ),
        );
      await tx
        .update(venda)
        .set({ criadoPorNome: removida })
        .where(and(eq(venda.unidadeId, unidadeId), eq(venda.criadoPor, contaId), ne(venda.criadoPorNome, removida)));
      await tx
        .update(venda)
        .set({ canceladaPorNome: removida })
        .where(
          and(eq(venda.unidadeId, unidadeId), eq(venda.canceladaPor, contaId), ne(venda.canceladaPorNome, removida)),
        );
      await tx
        .update(movimentoDaVenda)
        .set({ registradoPorNome: removida })
        .where(
          and(
            eq(movimentoDaVenda.unidadeId, unidadeId),
            eq(movimentoDaVenda.registradoPor, contaId),
            ne(movimentoDaVenda.registradoPorNome, removida),
          ),
        );
      await tx
        .update(movimentoDaVenda)
        .set({ removidoPorNome: removida })
        .where(
          and(
            eq(movimentoDaVenda.unidadeId, unidadeId),
            eq(movimentoDaVenda.removidoPor, contaId),
            ne(movimentoDaVenda.removidoPorNome, removida),
          ),
        );
    }

    return { anonimizados, apagados };
  },
};
