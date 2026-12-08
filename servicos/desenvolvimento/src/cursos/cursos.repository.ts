/**
 * Acesso a dados da Universidade MK. Mesmo padrão dos outros serviços: as operações recebem a transação aberta
 * com `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta.
 *
 * "Mês" é calculado no PRÓPRIO banco, no fuso da unidade, como nas tarefas.
 */
import { Injectable } from '@nestjs/common';
import {
  FUSO_HORARIO_DA_UNIDADE,
  MAXIMO_DE_CURSOS_POR_UNIDADE,
  type CategoriaDeCurso,
  type Curso,
  type ListarCursosQueryValidada,
  type RegistroDeCurso,
  type ResumoDosCursos,
  type StatusDoCurso,
} from '@central/contratos';
import { Banco, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, eq, gte, ilike, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { curso, registroDeCurso } from './cursos.schema.js';

const INICIO_DO_MES = sql`(date_trunc('month', now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text))::date`;

/** Conta as linhas que atendem à condição (o count do PostgreSQL vem como texto; vira número). */
const contarSe = (condicao: SQL | undefined) => sql<number>`count(*) filter (where ${condicao})`.mapWith(Number);

/** Escapa curingas do LIKE (% e _) para que a busca seja literal. */
function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

/** Colunas do curso com a contagem dos registros por status (do LEFT JOIN com registro_de_curso). */
const colunasDoCurso = {
  id: curso.id,
  titulo: curso.titulo,
  categoria: curso.categoria,
  arquivadoEm: curso.arquivadoEm,
  criadoEm: curso.criadoEm,
  atualizadoEm: curso.atualizadoEm,
  concluidos: contarSe(eq(registroDeCurso.status, 'concluido')),
  naoRealizados: contarSe(eq(registroDeCurso.status, 'nao_realizado')),
};

interface LinhaDoCurso {
  id: string;
  titulo: string;
  categoria: string;
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
  concluidos: number;
  naoRealizados: number;
}

function paraCurso(linha: LinhaDoCurso): Curso {
  return {
    id: linha.id,
    titulo: linha.titulo,
    categoria: linha.categoria as CategoriaDeCurso,
    arquivadoEm: linha.arquivadoEm?.toISOString() ?? null,
    concluidos: linha.concluidos,
    naoRealizados: linha.naoRealizados,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

const colunasDoRegistro = {
  id: registroDeCurso.id,
  cursoId: registroDeCurso.cursoId,
  consultoraId: registroDeCurso.consultoraId,
  status: registroDeCurso.status,
  concluidoEm: registroDeCurso.concluidoEm,
  observacoes: registroDeCurso.observacoes,
  atualizadoEm: registroDeCurso.atualizadoEm,
};

interface LinhaDoRegistro {
  id: string;
  cursoId: string;
  consultoraId: string;
  status: string;
  concluidoEm: string | null;
  observacoes: string | null;
  atualizadoEm: Date;
}

function paraRegistro(linha: LinhaDoRegistro): RegistroDeCurso {
  return {
    ...linha,
    status: linha.status as StatusDoCurso,
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

export interface DadosDoRegistro {
  status: StatusDoCurso;
  concluidoEm: string | null;
  observacoes: string | null;
}

@Injectable()
export class CursosRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  /**
   * Trava o catálogo da unidade até o fim da transação (trava consultiva do PostgreSQL). Criar cursos vai um de
   * cada vez: o limite por unidade e a inclusão dos oficiais não se atropelam.
   */
  async travarCatalogo(tx: Transacao, contexto: ContextoDaUnidade): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`curso:${contexto.unidadeId}`}, 0))`);
  }

  /** Títulos de todos os cursos da unidade (arquivados inclusive), em minúsculas. */
  async titulos(tx: Transacao, contexto: ContextoDaUnidade): Promise<string[]> {
    const linhas = await tx
      .select({ titulo: sql<string>`lower(${curso.titulo})` })
      .from(curso)
      .where(eq(curso.unidadeId, contexto.unidadeId))
      .limit(MAXIMO_DE_CURSOS_POR_UNIDADE + 1);
    return linhas.map((linha) => linha.titulo);
  }

  async listar(tx: Transacao, contexto: ContextoDaUnidade, filtros: ListarCursosQueryValidada): Promise<Curso[]> {
    const condicoes: (SQL | undefined)[] = [eq(curso.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativos') condicoes.push(isNull(curso.arquivadoEm));
    if (filtros.situacao === 'arquivados') condicoes.push(isNotNull(curso.arquivadoEm));
    if (filtros.categoria) condicoes.push(eq(curso.categoria, filtros.categoria));
    if (filtros.busca) condicoes.push(ilike(curso.titulo, `%${escaparLike(filtros.busca)}%`));
    const linhas = await this.selecionarCursos(tx)
      .where(and(...condicoes))
      .groupBy(curso.id)
      // Ordem de inclusão: os oficiais ficam na ordem do PDF, e os novos vêm depois.
      .orderBy(asc(curso.criadoEm), asc(curso.id))
      .limit(MAXIMO_DE_CURSOS_POR_UNIDADE);
    return linhas.map(paraCurso);
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Curso | undefined> {
    const [linha] = await this.selecionarCursos(tx)
      .where(and(eq(curso.unidadeId, contexto.unidadeId), eq(curso.id, id)))
      .groupBy(curso.id)
      .limit(1);
    return linha ? paraCurso(linha) : undefined;
  }

  /**
   * Lê o arquivamento e TRAVA a linha até o fim da transação. "update" para alterar o curso; "share" para
   * registrar status (vários registros ao mesmo tempo, mas nenhum durante o arquivamento).
   */
  async bloquear(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    modo: 'update' | 'share',
  ): Promise<{ arquivado: boolean } | undefined> {
    const [linha] = await tx
      .select({ arquivadoEm: curso.arquivadoEm })
      .from(curso)
      .where(and(eq(curso.unidadeId, contexto.unidadeId), eq(curso.id, id)))
      .for(modo);
    return linha ? { arquivado: linha.arquivadoEm !== null } : undefined;
  }

  async inserir(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: { titulo: string; categoria: CategoriaDeCurso },
  ): Promise<Curso> {
    const [criado] = await tx
      .insert(curso)
      .values({
        ...dados,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: curso.id });
    const cursoCriado = criado && (await this.buscar(tx, contexto, criado.id));
    if (!cursoCriado) throw new Error('Curso criado não foi encontrado na mesma transação.');
    return cursoCriado;
  }

  async atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: Partial<Pick<typeof curso.$inferInsert, 'titulo' | 'categoria' | 'arquivadoEm'>>,
  ): Promise<Curso | undefined> {
    const [atualizado] = await tx
      .update(curso)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(curso.unidadeId, contexto.unidadeId), eq(curso.id, id)))
      .returning({ id: curso.id });
    return atualizado ? this.buscar(tx, contexto, atualizado.id) : undefined;
  }

  /** Grava o status de um curso para uma consultora: cria o registro ou atualiza o que já existe. */
  async registrar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    cursoId: string,
    consultoraId: string,
    dados: DadosDoRegistro,
  ): Promise<RegistroDeCurso> {
    const [linha] = await tx
      .insert(registroDeCurso)
      .values({
        ...dados,
        unidadeId: contexto.unidadeId,
        cursoId,
        consultoraId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .onConflictDoUpdate({
        target: [registroDeCurso.unidadeId, registroDeCurso.cursoId, registroDeCurso.consultoraId],
        set: { ...dados, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId },
      })
      .returning(colunasDoRegistro);
    if (!linha) throw new Error('Registro gravado não foi devolvido pelo banco.');
    return paraRegistro(linha);
  }

  async registrosDoCurso(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    cursoId: string,
    consultoraIds: readonly string[],
  ): Promise<RegistroDeCurso[]> {
    const linhas = await tx
      .select(colunasDoRegistro)
      .from(registroDeCurso)
      .where(
        and(
          eq(registroDeCurso.unidadeId, contexto.unidadeId),
          eq(registroDeCurso.cursoId, cursoId),
          inArray(registroDeCurso.consultoraId, [...consultoraIds]),
        ),
      )
      .orderBy(asc(registroDeCurso.consultoraId));
    return linhas.map(paraRegistro);
  }

  /** No máximo um registro por curso, e a unidade tem no máximo MAXIMO_DE_CURSOS_POR_UNIDADE cursos. */
  async registrosDaConsultora(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    consultoraId: string,
  ): Promise<RegistroDeCurso[]> {
    const linhas = await tx
      .select(colunasDoRegistro)
      .from(registroDeCurso)
      .where(and(eq(registroDeCurso.unidadeId, contexto.unidadeId), eq(registroDeCurso.consultoraId, consultoraId)))
      .orderBy(asc(registroDeCurso.cursoId))
      .limit(MAXIMO_DE_CURSOS_POR_UNIDADE);
    return linhas.map(paraRegistro);
  }

  /**
   * Indicadores do painel. As consultas vão uma depois da outra, nunca com Promise.all: a transação tem uma
   * conexão só, e o driver pg não aceita consultas simultâneas na mesma conexão.
   */
  async resumo(tx: Transacao, contexto: ContextoDaUnidade): Promise<ResumoDosCursos> {
    const [cursos] = await tx
      .select({ ativos: count() })
      .from(curso)
      .where(and(eq(curso.unidadeId, contexto.unidadeId), isNull(curso.arquivadoEm)));
    const [conclusoes] = await tx
      .select({ noMes: count() })
      .from(registroDeCurso)
      .where(
        and(
          eq(registroDeCurso.unidadeId, contexto.unidadeId),
          eq(registroDeCurso.status, 'concluido'),
          gte(registroDeCurso.concluidoEm, INICIO_DO_MES),
        ),
      );
    return { cursosAtivos: cursos?.ativos ?? 0, concluidosNoMes: conclusoes?.noMes ?? 0 };
  }

  private selecionarCursos(tx: Transacao) {
    return tx
      .select(colunasDoCurso)
      .from(curso)
      .leftJoin(
        registroDeCurso,
        and(eq(registroDeCurso.unidadeId, curso.unidadeId), eq(registroDeCurso.cursoId, curso.id)),
      )
      .$dynamic();
  }
}
