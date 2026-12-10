/**
 * Exportação dos dados de uma titular na equipe (ADR 0032): consultora, reativação, potencial e contatos.
 * Só leitura, dentro de `naUnidade` e com filtro por `unidade_id` em toda consulta. Um ID de outra unidade não acha nada.
 */
import { Injectable } from '@nestjs/common';
import { and, eq, getTableName, inArray, or, type SQL } from 'drizzle-orm';
import type { ExportarDadosDoTitularQueryValidada, SecaoExportada } from '@central/contratos';
import { Banco, type ContextoDaUnidade, montarSecaoExportada } from '@central/nucleo/banco';
import { consultora } from '../consultoras/consultoras.schema.js';
import { interacaoPotencial, potencial } from '../potenciais/potenciais.schema.js';
import { acompanhamentoReativacao, interacaoReativacao } from '../reativacao/reativacao.schema.js';

@Injectable()
export class TitularesRepository {
  constructor(private readonly banco: Banco) {}

  exportar(contexto: ContextoDaUnidade, pessoa: ExportarDadosDoTitularQueryValidada): Promise<SecaoExportada[]> {
    const unidadeId = contexto.unidadeId;
    return this.banco.naUnidade(contexto, async (tx) => {
      // Consultora: pelo cadastro ou pela conta de acesso ligada a ele.
      const daConsultora: SQL[] = [];
      if (pessoa.consultoraId) daConsultora.push(eq(consultora.id, pessoa.consultoraId));
      if (pessoa.contaId) daConsultora.push(eq(consultora.usuarioId, pessoa.contaId));
      const consultoras =
        daConsultora.length > 0
          ? await tx
              .select()
              .from(consultora)
              .where(and(eq(consultora.unidadeId, unidadeId), or(...daConsultora)))
          : [];
      const idsDasConsultoras = consultoras.map((linha) => linha.id);

      const acompanhamentos =
        idsDasConsultoras.length > 0
          ? await tx
              .select()
              .from(acompanhamentoReativacao)
              .where(
                and(
                  eq(acompanhamentoReativacao.unidadeId, unidadeId),
                  inArray(acompanhamentoReativacao.consultoraId, idsDasConsultoras),
                ),
              )
          : [];
      const contatosDeReativacao =
        acompanhamentos.length > 0
          ? await tx
              .select()
              .from(interacaoReativacao)
              .where(
                and(
                  eq(interacaoReativacao.unidadeId, unidadeId),
                  inArray(
                    interacaoReativacao.acompanhamentoId,
                    acompanhamentos.map((linha) => linha.id),
                  ),
                ),
              )
          : [];

      // Potencial: pelo cadastro ou pela consultora em que ele se converteu (o começo da história dela).
      const doPotencial: SQL[] = [];
      if (pessoa.potencialId) doPotencial.push(eq(potencial.id, pessoa.potencialId));
      if (idsDasConsultoras.length > 0) doPotencial.push(inArray(potencial.consultoraId, idsDasConsultoras));
      const potenciais =
        doPotencial.length > 0
          ? await tx
              .select()
              .from(potencial)
              .where(and(eq(potencial.unidadeId, unidadeId), or(...doPotencial)))
          : [];
      const contatosDePotencial =
        potenciais.length > 0
          ? await tx
              .select()
              .from(interacaoPotencial)
              .where(
                and(
                  eq(interacaoPotencial.unidadeId, unidadeId),
                  inArray(
                    interacaoPotencial.potencialId,
                    potenciais.map((linha) => linha.id),
                  ),
                ),
              )
          : [];

      // Uma seção de cada vez: nada de consultas paralelas na mesma transação.
      return [
        await montarSecaoExportada(tx, unidadeId, 'cadastro_de_consultora', [
          { tabela: getTableName(consultora), linhas: consultoras },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'reativacao', [
          { tabela: getTableName(acompanhamentoReativacao), linhas: acompanhamentos },
          { tabela: getTableName(interacaoReativacao), linhas: contatosDeReativacao },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'cadastro_de_potencial', [
          { tabela: getTableName(potencial), linhas: potenciais },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'contatos_de_potencial', [
          { tabela: getTableName(interacaoPotencial), linhas: contatosDePotencial },
        ]),
      ];
    });
  }
}
