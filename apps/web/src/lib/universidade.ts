/**
 * Universidade MK na web: filtros do catálogo, cursos oficiais que faltam e o progresso de cada consultora.
 * As regras vêm de `@central/contratos`; o serviço de desenvolvimento guarda só os registros, e a lista de
 * consultoras vem da equipe (ADR 0021 e 0026).
 */
import {
  CATEGORIAS_DE_CURSO,
  CURSOS_OFICIAIS,
  STATUS_DO_CURSO,
  type CategoriaDeCurso,
  type Curso,
  type RegistroDeCurso,
  type StatusDoCurso,
} from '@central/contratos';

export type SituacaoDoCurso = 'ativos' | 'arquivados' | 'todos';
const SITUACOES: readonly string[] = ['ativos', 'arquivados', 'todos'];

/** Filtros do catálogo vindos da URL. Valor desconhecido vira o padrão (ativos, todas as categorias). */
export function lerFiltrosDoCatalogo(parametros: { categoria?: string; situacao?: string }): {
  categoria: CategoriaDeCurso | '';
  situacao: SituacaoDoCurso;
} {
  const categoria = (CATEGORIAS_DE_CURSO as readonly string[]).includes(parametros.categoria ?? '')
    ? (parametros.categoria as CategoriaDeCurso)
    : '';
  const situacao = SITUACOES.includes(parametros.situacao ?? '') ? (parametros.situacao as SituacaoDoCurso) : 'ativos';
  return { categoria, situacao };
}

/** Filtro de status da página do curso. Vazio = todos. */
export function lerFiltroDeStatus(texto: string): StatusDoCurso | '' {
  return (STATUS_DO_CURSO as readonly string[]).includes(texto) ? (texto as StatusDoCurso) : '';
}

/** Aplica os filtros do catálogo sobre a lista completa da unidade (a API devolve no máximo 100 cursos). */
export function filtrarCatalogo(
  cursos: readonly Curso[],
  filtros: { categoria: CategoriaDeCurso | ''; situacao: SituacaoDoCurso },
): Curso[] {
  return cursos.filter(
    (curso) =>
      (filtros.categoria === '' || curso.categoria === filtros.categoria) &&
      (filtros.situacao === 'todos' || (filtros.situacao === 'ativos') === (curso.arquivadoEm === null)),
  );
}

/**
 * Cursos oficiais que ainda não estão no catálogo, pela mesma regra da API: título igual, sem diferença de
 * maiúsculas, contando os arquivados. A lista precisa ser a da unidade inteira (situacao=todos).
 */
export function oficiaisQueFaltam(todosOsCursos: readonly Curso[]): number {
  const titulos = new Set(todosOsCursos.map((curso) => curso.titulo.toLowerCase()));
  return CURSOS_OFICIAIS.filter((oficial) => !titulos.has(oficial.titulo.toLowerCase())).length;
}

/** Status de uma consultora num curso: sem registro gravado, ela está "sem registro". */
export function statusDe(registro: RegistroDeCurso | undefined): StatusDoCurso {
  return registro?.status ?? 'sem_registro';
}

/** Registros indexados por uma chave (consultora, na página do curso; curso, no perfil da consultora). */
export function registrosPor(
  registros: readonly RegistroDeCurso[],
  chave: 'consultoraId' | 'cursoId',
): Map<string, RegistroDeCurso> {
  return new Map(registros.map((registro) => [registro[chave], registro]));
}

/** Progresso da consultora: cursos concluídos entre os cursos ativos do catálogo. */
export function progressoDaConsultora(
  cursosAtivos: readonly Curso[],
  registrosDaConsultora: readonly RegistroDeCurso[],
): { concluidos: number; total: number } {
  const porCurso = registrosPor(registrosDaConsultora, 'cursoId');
  const concluidos = cursosAtivos.filter((curso) => statusDe(porCurso.get(curso.id)) === 'concluido').length;
  return { concluidos, total: cursosAtivos.length };
}
