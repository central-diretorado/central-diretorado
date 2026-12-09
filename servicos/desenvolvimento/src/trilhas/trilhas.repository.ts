/**
 * Acesso a dados das Trilhas. Mesmo padrão dos outros módulos: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta.
 *
 * As etapas são lidas com a linha TRAVADA (`bloquear...`, `for update`) e regravadas inteiras: duas alterações ao
 * mesmo tempo na mesma trilha (ou no mesmo plano) acontecem uma depois da outra, e nenhuma se perde.
 */
import { Injectable } from '@nestjs/common';
import {
  MAXIMO_DE_PLANOS_NA_LISTA,
  MAXIMO_DE_TRILHAS_POR_UNIDADE,
  type Etapa,
  type EtapaDoPlano,
  type ListarPlanosQueryValidada,
  type ListarTrilhasQueryValidada,
  type PlanoIndividual,
  type Trilha,
} from '@central/contratos';
import { Banco, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { planoIndividual, trilha } from './trilhas.schema.js';

/**
 * Planos não arquivados de cada trilha (subconsulta correlacionada; o RLS vale também aqui). Os nomes vão escritos
 * por extenso: dentro do select, o drizzle escreve as colunas sem a tabela, e "trilha_id = id" compararia o plano
 * com ele mesmo.
 */
const planosEmAndamento = sql<number>`(
  select count(*)::int from plano_individual as p
  where p.unidade_id = "trilha"."unidade_id" and p.trilha_id = "trilha"."id" and p.arquivado_em is null
)`;

const colunasDaTrilha = {
  id: trilha.id,
  nome: trilha.nome,
  descricao: trilha.descricao,
  etapas: trilha.etapas,
  planosEmAndamento,
  arquivadoEm: trilha.arquivadoEm,
  criadoEm: trilha.criadoEm,
  atualizadoEm: trilha.atualizadoEm,
};

interface Datas {
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

/** Datas do banco (Date) para texto ISO, como a API devolve. */
function comDatasEmTexto<T extends Datas>(
  linha: T,
): Omit<T, keyof Datas> & { arquivadoEm: string | null; criadoEm: string; atualizadoEm: string } {
  return {
    ...linha,
    arquivadoEm: linha.arquivadoEm?.toISOString() ?? null,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

const colunasDoPlano = {
  id: planoIndividual.id,
  consultoraId: planoIndividual.consultoraId,
  trilhaId: planoIndividual.trilhaId,
  nomeDaTrilha: trilha.nome,
  objetivo: planoIndividual.objetivo,
  inicio: planoIndividual.inicio,
  prazo: planoIndividual.prazo,
  observacoes: planoIndividual.observacoes,
  etapas: planoIndividual.etapas,
  arquivadoEm: planoIndividual.arquivadoEm,
  criadoEm: planoIndividual.criadoEm,
  atualizadoEm: planoIndividual.atualizadoEm,
};

export type ValoresDaTrilha = Partial<
  Pick<typeof trilha.$inferInsert, 'nome' | 'descricao' | 'etapas' | 'arquivadoEm'>
>;

export type ValoresDoPlano = Partial<
  Pick<typeof planoIndividual.$inferInsert, 'objetivo' | 'inicio' | 'prazo' | 'observacoes' | 'etapas' | 'arquivadoEm'>
>;

export interface NovoPlano {
  consultoraId: string;
  trilhaId: string;
  objetivo: string | null;
  inicio: string;
  prazo: string | null;
  observacoes: string | null;
  etapas: EtapaDoPlano[];
}

@Injectable()
export class TrilhasRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  /** Trava a lista de trilhas da unidade até o fim da transação: o limite por unidade não se atropela. */
  async travarTrilhas(tx: Transacao, contexto: ContextoDaUnidade): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`trilha:${contexto.unidadeId}`}, 0))`);
  }

  /** Quantas trilhas a unidade tem, arquivadas inclusive. */
  async contarTrilhas(tx: Transacao, contexto: ContextoDaUnidade): Promise<number> {
    const [linha] = await tx.select({ total: count() }).from(trilha).where(eq(trilha.unidadeId, contexto.unidadeId));
    return linha?.total ?? 0;
  }

  async listarTrilhas(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarTrilhasQueryValidada,
  ): Promise<Trilha[]> {
    const condicoes: (SQL | undefined)[] = [eq(trilha.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativos') condicoes.push(isNull(trilha.arquivadoEm));
    if (filtros.situacao === 'arquivados') condicoes.push(isNotNull(trilha.arquivadoEm));
    const linhas = await tx
      .select(colunasDaTrilha)
      .from(trilha)
      .where(and(...condicoes))
      .orderBy(asc(sql`lower(${trilha.nome})`), asc(trilha.id))
      .limit(MAXIMO_DE_TRILHAS_POR_UNIDADE);
    return linhas.map(comDatasEmTexto);
  }

  async buscarTrilha(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Trilha | undefined> {
    const [linha] = await tx
      .select(colunasDaTrilha)
      .from(trilha)
      .where(and(eq(trilha.unidadeId, contexto.unidadeId), eq(trilha.id, id)))
      .limit(1);
    return linha ? comDatasEmTexto(linha) : undefined;
  }

  /** Lê o arquivamento e as etapas e TRAVA a linha até o fim da transação. */
  async bloquearTrilha(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ arquivado: boolean; etapas: Etapa[] } | undefined> {
    const [linha] = await tx
      .select({ arquivadoEm: trilha.arquivadoEm, etapas: trilha.etapas })
      .from(trilha)
      .where(and(eq(trilha.unidadeId, contexto.unidadeId), eq(trilha.id, id)))
      .for('update');
    return linha ? { arquivado: linha.arquivadoEm !== null, etapas: linha.etapas } : undefined;
  }

  async inserirTrilha(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    valores: { nome: string; descricao: string | null },
  ): Promise<string> {
    const [linha] = await tx
      .insert(trilha)
      .values({
        ...valores,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: trilha.id });
    if (!linha) throw new Error('Trilha criada não foi devolvida pelo banco.');
    return linha.id;
  }

  async atualizarTrilha(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: ValoresDaTrilha,
  ): Promise<boolean> {
    const linhas = await tx
      .update(trilha)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(trilha.unidadeId, contexto.unidadeId), eq(trilha.id, id)))
      .returning({ id: trilha.id });
    return linhas.length > 0;
  }

  /** Os planos mais recentes primeiro, no máximo MAXIMO_DE_PLANOS_NA_LISTA. */
  async listarPlanos(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarPlanosQueryValidada,
  ): Promise<PlanoIndividual[]> {
    const condicoes: (SQL | undefined)[] = [eq(planoIndividual.unidadeId, contexto.unidadeId)];
    if (filtros.consultoraId) condicoes.push(eq(planoIndividual.consultoraId, filtros.consultoraId));
    if (filtros.trilhaId) condicoes.push(eq(planoIndividual.trilhaId, filtros.trilhaId));
    if (filtros.situacao === 'ativos') condicoes.push(isNull(planoIndividual.arquivadoEm));
    if (filtros.situacao === 'arquivados') condicoes.push(isNotNull(planoIndividual.arquivadoEm));
    const linhas = await this.consultaDePlanos(tx)
      .where(and(...condicoes))
      .orderBy(desc(planoIndividual.criadoEm), desc(planoIndividual.id))
      .limit(MAXIMO_DE_PLANOS_NA_LISTA);
    return linhas.map(comDatasEmTexto);
  }

  async buscarPlano(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<PlanoIndividual | undefined> {
    const [linha] = await this.consultaDePlanos(tx)
      .where(and(eq(planoIndividual.unidadeId, contexto.unidadeId), eq(planoIndividual.id, id)))
      .limit(1);
    return linha ? comDatasEmTexto(linha) : undefined;
  }

  /** Lê o que as regras do plano precisam e TRAVA a linha até o fim da transação. */
  async bloquearPlano(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ arquivado: boolean; inicio: string; prazo: string | null; etapas: EtapaDoPlano[] } | undefined> {
    const [linha] = await tx
      .select({
        arquivadoEm: planoIndividual.arquivadoEm,
        inicio: planoIndividual.inicio,
        prazo: planoIndividual.prazo,
        etapas: planoIndividual.etapas,
      })
      .from(planoIndividual)
      .where(and(eq(planoIndividual.unidadeId, contexto.unidadeId), eq(planoIndividual.id, id)))
      .for('update');
    if (!linha) return undefined;
    const { arquivadoEm, ...resto } = linha;
    return { ...resto, arquivado: arquivadoEm !== null };
  }

  async inserirPlano(tx: Transacao, contexto: ContextoDaUnidade, valores: NovoPlano): Promise<string> {
    const [linha] = await tx
      .insert(planoIndividual)
      .values({
        ...valores,
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: planoIndividual.id });
    if (!linha) throw new Error('Plano criado não foi devolvido pelo banco.');
    return linha.id;
  }

  async atualizarPlano(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: ValoresDoPlano,
  ): Promise<boolean> {
    const linhas = await tx
      .update(planoIndividual)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(planoIndividual.unidadeId, contexto.unidadeId), eq(planoIndividual.id, id)))
      .returning({ id: planoIndividual.id });
    return linhas.length > 0;
  }

  /** O plano com o nome atual da trilha (FK composta: a trilha é sempre da mesma unidade). */
  private consultaDePlanos(tx: Transacao) {
    return tx
      .select(colunasDoPlano)
      .from(planoIndividual)
      .innerJoin(trilha, and(eq(trilha.unidadeId, planoIndividual.unidadeId), eq(trilha.id, planoIndividual.trilhaId)))
      .$dynamic();
  }
}
