/**
 * Exportação dos dados de uma titular na execução (ADR 0032): tarefas e compromissos ligados à consultora ou ao
 * potencial, a ficha da cliente e todos os registros de consentimento de ofertas (concessões e revogações).
 * Só leitura, dentro de `naUnidade` e com filtro por `unidade_id` em toda consulta. Um ID de outra unidade não acha nada.
 */
import { Injectable } from '@nestjs/common';
import { and, eq, getTableName, or, type SQL } from 'drizzle-orm';
import type { ExportarDadosDoTitularQueryValidada, SecaoExportada } from '@central/contratos';
import { Banco, type ContextoDaUnidade, montarSecaoExportada } from '@central/nucleo/banco';
import { compromisso } from '../agenda/agenda.schema.js';
import { cliente, consentimentoDeOfertas } from '../clientes/clientes.schema.js';
import { tarefa } from '../tarefas/tarefas.schema.js';

type TabelaComVinculo = typeof tarefa | typeof compromisso;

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
      const vinculoDaTarefa = filtroDoVinculo(tarefa, pessoa);
      const tarefas = vinculoDaTarefa
        ? await tx
            .select()
            .from(tarefa)
            .where(and(eq(tarefa.unidadeId, unidadeId), vinculoDaTarefa))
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

      // Uma seção de cada vez: nada de consultas paralelas na mesma transação.
      return [
        await montarSecaoExportada(tx, unidadeId, 'tarefas', [{ tabela: getTableName(tarefa), linhas: tarefas }]),
        await montarSecaoExportada(tx, unidadeId, 'compromissos', [
          { tabela: getTableName(compromisso), linhas: compromissos },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'ficha_da_cliente', [
          { tabela: getTableName(cliente), linhas: fichas },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'consentimentos_de_ofertas', [
          { tabela: getTableName(consentimentoDeOfertas), linhas: consentimentos },
        ]),
      ];
    });
  }
}
