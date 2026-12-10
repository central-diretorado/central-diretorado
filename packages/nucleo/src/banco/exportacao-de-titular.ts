/**
 * Exportação dos dados de uma titular (ADR 0032): junta os registros de um assunto com o histórico de alterações de
 * cada um, lido da `registro_auditoria` do próprio serviço, com o conteúdo copiado.
 *
 * Roda dentro de `banco.naUnidade(...)`: o RLS limita à unidade, e a consulta filtra por `unidade_id` também.
 * Nada é gravado: a exportação só lê, e a resposta não fica guardada no servidor.
 */
import { type SQL, sql } from 'drizzle-orm';
import type { AlteracaoExportada, AssuntoDaExportacao, RegistroExportado, SecaoExportada } from '@central/contratos';
import type { Transacao } from './banco.js';

/**
 * Campos que não são dado da titular: a unidade e quem criou, alterou ou registrou (`criadoPor`, `registradoPor`,
 * `registradoPorNome`...). O nome e o ID de outra pessoa não precisam chegar à titular.
 */
function ficaForaDaExportacao(campo: string): boolean {
  return campo === 'unidadeId' || campo.endsWith('Por') || campo.endsWith('PorNome');
}

/** Linhas de uma tabela, como o Drizzle devolve (campos em camelCase), com o `id` do registro. */
export interface GrupoDeRegistros {
  /** Nome da tabela no banco, como o gatilho de auditoria grava em `registro_auditoria.tabela`. */
  tabela: string;
  linhas: readonly ({ id: string } & Record<string, unknown>)[];
}

/** Linha da `registro_auditoria`, como o PostgreSQL devolve. */
export interface LinhaDoHistorico {
  registro_id: string;
  operacao: string;
  usuario_papel: string | null;
  dados_anteriores: unknown;
  dados_novos: unknown;
  ocorrido_em: Date | string;
}

function paraCamelCase(chave: string): string {
  return chave.replace(/_([a-z])/g, (_, letra: string) => letra.toUpperCase());
}

/**
 * Os campos do registro em JSON: sem os campos internos e com datas em ISO 8601.
 * Aceita chaves em snake_case (cópia do histórico) ou camelCase (linha do Drizzle) e devolve camelCase.
 */
export function paraDadosExportados(dados: unknown): RegistroExportado['dados'] | null {
  if (typeof dados !== 'object' || dados === null || Array.isArray(dados)) return null;
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(dados)) {
    const nome = paraCamelCase(chave);
    if (ficaForaDaExportacao(nome)) continue;
    saida[nome] = valor === undefined ? null : valor;
  }
  // JSON.stringify converte Date em ISO 8601 (toJSON); o resultado é JSON puro, como o contrato pede.
  return JSON.parse(JSON.stringify(saida)) as RegistroExportado['dados'];
}

export function paraAlteracaoExportada(linha: LinhaDoHistorico): AlteracaoExportada {
  return {
    operacao: linha.operacao as AlteracaoExportada['operacao'],
    ocorridoEm: new Date(linha.ocorrido_em).toISOString(),
    autorPapel: linha.usuario_papel,
    dadosAnteriores: paraDadosExportados(linha.dados_anteriores),
    dadosNovos: paraDadosExportados(linha.dados_novos),
  };
}

async function lerHistorico(
  tx: Transacao,
  unidadeId: string,
  tabela: string,
  ids: readonly string[],
): Promise<Map<string, AlteracaoExportada[]>> {
  const porRegistro = new Map<string, AlteracaoExportada[]>();
  if (ids.length === 0) return porRegistro;
  const idsDosRegistros: SQL = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
  const resultado = await tx.execute<LinhaDoHistorico & Record<string, unknown>>(sql`
    select registro_id, operacao, usuario_papel, dados_anteriores, dados_novos, ocorrido_em
      from registro_auditoria
     where unidade_id = ${unidadeId}
       and tabela = ${tabela}
       and registro_id in (${idsDosRegistros})
     order by ocorrido_em, id`);
  for (const linha of resultado.rows) {
    const alteracoes = porRegistro.get(linha.registro_id) ?? [];
    alteracoes.push(paraAlteracaoExportada(linha));
    porRegistro.set(linha.registro_id, alteracoes);
  }
  return porRegistro;
}

/**
 * Monta uma seção da exportação: cada linha vira um registro com os campos e o histórico completo, em ordem
 * cronológica. As tabelas são lidas uma de cada vez (nada de consultas paralelas numa transação).
 */
export async function montarSecaoExportada(
  tx: Transacao,
  unidadeId: string,
  assunto: AssuntoDaExportacao,
  grupos: readonly GrupoDeRegistros[],
): Promise<SecaoExportada> {
  const registros: RegistroExportado[] = [];
  for (const grupo of grupos) {
    const historico = await lerHistorico(
      tx,
      unidadeId,
      grupo.tabela,
      grupo.linhas.map((linha) => linha.id),
    );
    for (const linha of grupo.linhas) {
      registros.push({
        id: linha.id,
        dados: paraDadosExportados(linha) ?? {},
        historico: historico.get(linha.id) ?? [],
      });
    }
  }
  return { assunto, registros };
}
