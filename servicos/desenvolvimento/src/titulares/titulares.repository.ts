/**
 * Exportação dos dados de uma titular no desenvolvimento (ADR 0032): registros de curso e planos individuais da
 * consultora, com o título do curso e o nome da trilha para a declaração ficar legível.
 * Só leitura, dentro de `naUnidade` e com filtro por `unidade_id` em toda consulta. Um ID de outra unidade não acha nada.
 * Metas e marcos são da unidade, não de uma pessoa, e não entram.
 */
import { Injectable } from '@nestjs/common';
import { and, eq, getTableColumns, getTableName } from 'drizzle-orm';
import type { ExportarDadosDoTitularQueryValidada, SecaoExportada } from '@central/contratos';
import { Banco, type ContextoDaUnidade, montarSecaoExportada } from '@central/nucleo/banco';
import { curso, registroDeCurso } from '../cursos/cursos.schema.js';
import { planoIndividual, trilha } from '../trilhas/trilhas.schema.js';

@Injectable()
export class TitularesRepository {
  constructor(private readonly banco: Banco) {}

  exportar(contexto: ContextoDaUnidade, pessoa: ExportarDadosDoTitularQueryValidada): Promise<SecaoExportada[]> {
    const unidadeId = contexto.unidadeId;
    const consultoraId = pessoa.consultoraId;
    return this.banco.naUnidade(contexto, async (tx) => {
      const registros = consultoraId
        ? await tx
            .select({ ...getTableColumns(registroDeCurso), cursoTitulo: curso.titulo })
            .from(registroDeCurso)
            .leftJoin(curso, and(eq(curso.unidadeId, registroDeCurso.unidadeId), eq(curso.id, registroDeCurso.cursoId)))
            .where(and(eq(registroDeCurso.unidadeId, unidadeId), eq(registroDeCurso.consultoraId, consultoraId)))
        : [];

      const planos = consultoraId
        ? await tx
            .select({ ...getTableColumns(planoIndividual), trilhaNome: trilha.nome })
            .from(planoIndividual)
            .leftJoin(
              trilha,
              and(eq(trilha.unidadeId, planoIndividual.unidadeId), eq(trilha.id, planoIndividual.trilhaId)),
            )
            .where(and(eq(planoIndividual.unidadeId, unidadeId), eq(planoIndividual.consultoraId, consultoraId)))
        : [];

      // Uma seção de cada vez: nada de consultas paralelas na mesma transação.
      return [
        await montarSecaoExportada(tx, unidadeId, 'registros_de_curso', [
          { tabela: getTableName(registroDeCurso), linhas: registros },
        ]),
        await montarSecaoExportada(tx, unidadeId, 'planos_individuais', [
          { tabela: getTableName(planoIndividual), linhas: planos },
        ]),
      ];
    });
  }
}
