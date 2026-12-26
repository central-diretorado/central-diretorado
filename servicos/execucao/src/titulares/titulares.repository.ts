/**
 * Exportação dos dados de uma titular na execução (ADR 0032): tarefas e compromissos ligados à consultora ou ao
 * potencial, as tarefas de que a consultora é a responsável, os passo a passo (roteiros) aplicados a ela, a ficha da
 * cliente, todos os registros de consentimento de ofertas (concessões e revogações) e as compras
 * da cliente, com os itens e os recebimentos e estornos.
 * Só leitura, dentro de `naUnidade` e com filtro por `unidade_id` em toda consulta. Um ID de outra unidade não acha nada.
 */
import { Injectable } from '@nestjs/common';
import { and, eq, getTableName, inArray, or, type SQL } from 'drizzle-orm';
import type { ExportarDadosDoTitularQueryValidada, SecaoExportada } from '@central/contratos';
import { Banco, type ContextoDaUnidade, montarSecaoExportada } from '@central/nucleo/banco';
import { compromisso } from '../agenda/agenda.schema.js';
import { cliente, consentimentoDeOfertas } from '../clientes/clientes.schema.js';
import { aplicacaoDeRoteiro } from '../roteiros/roteiros.schema.js';
import { tarefa } from '../tarefas/tarefas.schema.js';
import { itemDaVenda, movimentoDaVenda, venda } from '../vendas/vendas.schema.js';

/**
 * Campos do item que vão para a titular, em lista fechada: campo novo só entra se for acrescentado aqui. O custo
 * unitário fica de fora: é quanto a consultora pagou pelo produto, segredo comercial dela e não dado da cliente
 * (LGPD, art. 19, II). O item não muda depois da venda e não tem gatilho de auditoria, então o custo também não
 * aparece num histórico.
 */
const CAMPOS_DO_ITEM_EXPORTADOS = {
  id: itemDaVenda.id,
  vendaId: itemDaVenda.vendaId,
  produtoId: itemDaVenda.produtoId,
  posicao: itemDaVenda.posicao,
  nomeDoProduto: itemDaVenda.nomeDoProduto,
  quantidade: itemDaVenda.quantidade,
  precoUnitarioEmCentavos: itemDaVenda.precoUnitarioEmCentavos,
};

type TabelaComVinculo = typeof tarefa | typeof compromisso | typeof aplicacaoDeRoteiro;

/** Vínculo com a consultora ou com o potencial. A conta de acesso não entra: tarefa e compromisso não são dela. */
function filtroDoVinculo(tabela: TabelaComVinculo, pessoa: ExportarDadosDoTitularQueryValidada): SQL | undefined {
  const vinculos: SQL[] = [];
  if (pessoa.consultoraId) {
    vinculos.push(and(eq(tabela.vinculoTipo, 'consultora'), eq(tabela.vinculoId, pessoa.consultoraId)) as SQL);
  }
  if (pessoa.potencialId) {
    vinculos.push(and(eq(tabela.vinculoTipo, 'potencial'), eq(tabela.vinculoId, pessoa.potencialId)) as SQL);
  }
  return vinculos.length > 0 ? or(...vinculos) : undefined;
}

@Injectable()
export class TitularesRepository {
  constructor(private readonly banco: Banco) {}

  exportar(contexto: ContextoDaUnidade, pessoa: ExportarDadosDoTitularQueryValidada): Promise<SecaoExportada[]> {
    const unidadeId = contexto.unidadeId;
    return this.banco.naUnidade(contexto, async (tx) => {
      // Tarefas ligadas à pessoa e as de que a consultora é a responsável (com ou sem login).
      const vinculoDaTarefa = filtroDoVinculo(tarefa, pessoa);
      const daTarefa = [
        ...(vinculoDaTarefa ? [vinculoDaTarefa] : []),
        ...(pessoa.consultoraId ? [eq(tarefa.responsavelConsultoraId, pessoa.consultoraId)] : []),
      ];
      const tarefas =
        daTarefa.length > 0
          ? await tx
              .select()
              .from(tarefa)
              .where(and(eq(tarefa.unidadeId, unidadeId), or(...daTarefa)))
          : [];
      // Os passo a passo aplicados à pessoa: só IDs, datas e o andamento (as etapas são as tarefas acima).
      const vinculoDaAplicacao = filtroDoVinculo(aplicacaoDeRoteiro, pessoa);
      const aplicacoes = vinculoDaAplicacao
        ? await tx
            .select()
            .from(aplicacaoDeRoteiro)
            .where(and(eq(aplicacaoDeRoteiro.unidadeId, unidadeId), vinculoDaAplicacao))
        : [];

      const vinculoDoCompromisso = filtroDoVinculo(compromisso, pessoa);
      const compromissos = vinculoDoCompromisso
        ? await tx
            .select()
            .from(compromisso)
            .where(and(eq(compromisso.unidadeId, unidadeId), vinculoDoCompromisso))
        : [];

      const fichas = pessoa.clienteId
        ? await tx
            .select()
            .from(cliente)
            .where(and(eq(cliente.unidadeId, unidadeId), eq(cliente.id, pessoa.clienteId)))
        : [];
      const consentimentos =
        fichas.length > 0
          ? await tx
              .select()
              .from(consentimentoDeOfertas)
              .where(
                and(
                  eq(consentimentoDeOfertas.unidadeId, unidadeId),
                  eq(consentimentoDeOfertas.clienteId, fichas[0]!.id),
                ),
              )
              .orderBy(consentimentoDeOfertas.registradoEm, consentimentoDeOfertas.id)
          : [];

      // Todas as compras da cliente, também as canceladas e as que substituem outra: o histórico de cada uma vem junto.
      const vendas =
        fichas.length > 0
          ? await tx
              .select()
              .from(venda)
              .where(and(eq(venda.unidadeId, unidadeId), eq(venda.clienteId, fichas[0]!.id)))
              .orderBy(venda.data, venda.id)
          : [];
      const idsDasVendas = vendas.map((compra) => compra.id);
      const itens =
        idsDasVendas.length > 0
          ? await tx
              .select(CAMPOS_DO_ITEM_EXPORTADOS)
              .from(itemDaVenda)
              .where(and(eq(itemDaVenda.unidadeId, unidadeId), inArray(itemDaVenda.vendaId, idsDasVendas)))
              .orderBy(itemDaVenda.vendaId, itemDaVenda.posicao)
          : [];
      // Recebimentos e estornos, também os removidos (lançados por engano), que continuam no histórico da compra.
      const movimentos =
        idsDasVendas.length > 0
          ? await tx
              .select()
              .from(movimentoDaVenda)
              .where(and(eq(movimentoDaVenda.unidadeId, unidadeId), inArray(movimentoDaVenda.vendaId, idsDasVendas)))
              .orderBy(movimentoDaVenda.registradoEm, movimentoDaVenda.id)
          : [];

      // Uma seção de cada vez: nada de consultas paralelas na mesma transação.
      return [
        await montarSecaoExportada(tx, unidadeId, 'tarefas', [
          { tabela: getTableName(tarefa), linhas: tarefas },
          { tabela: getTableName(aplicacaoDeRoteiro), linhas: aplicacoes },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'compromissos', [
          { tabela: getTableName(compromisso), linhas: compromissos },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'ficha_da_cliente', [
          { tabela: getTableName(cliente), linhas: fichas },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'consentimentos_de_ofertas', [
          { tabela: getTableName(consentimentoDeOfertas), linhas: consentimentos },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'vendas', [
          { tabela: getTableName(venda), linhas: vendas },
          { tabela: getTableName(itemDaVenda), linhas: itens },
          { tabela: getTableName(movimentoDaVenda), linhas: movimentos },
        ]),
      ];
    });
  }
}
