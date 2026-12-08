/**
 * Acesso a dados das Metas. Mesmo padrão dos outros módulos: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta.
 *
 * O mês fechado é protegido na PRÓPRIA gravação (`on conflict ... where fechado_em is null`): gravar as metas e
 * fechar o mês ao mesmo tempo nunca alteram um mês já fechado, mesmo sem trava prévia.
 */
import { Injectable } from '@nestjs/common';
import {
  MAXIMO_DE_MARCOS_POR_UNIDADE,
  MAXIMO_DE_MESES_NO_HISTORICO,
  type ListarMarcosQueryValidada,
  type Marco,
  type MesDeMetas,
} from '@central/contratos';
import { Banco, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, between, count, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { marco, mesDeMetas } from './metas.schema.js';

/** AAAA-MM (API) para o dia 1 do mês (banco). */
const diaUm = (mes: string) => `${mes}-01`;

const colunasDoMes = {
  mes: mesDeMetas.mes,
  metaPontos: mesDeMetas.metaPontos,
  metaInicios: mesDeMetas.metaInicios,
  metaAtivas: mesDeMetas.metaAtivas,
  metaA3: mesDeMetas.metaA3,
  pontos: mesDeMetas.pontos,
  inicios: mesDeMetas.inicios,
  ativas: mesDeMetas.ativas,
  a3: mesDeMetas.a3,
  observacoes: mesDeMetas.observacoes,
  fechadoEm: mesDeMetas.fechadoEm,
  atualizadoEm: mesDeMetas.atualizadoEm,
};

interface LinhaDoMes extends Omit<MesDeMetas, 'fechadoEm' | 'atualizadoEm'> {
  fechadoEm: Date | null;
  atualizadoEm: Date;
}

function paraMes(linha: LinhaDoMes): MesDeMetas {
  return {
    ...linha,
    mes: linha.mes.slice(0, 7),
    fechadoEm: linha.fechadoEm?.toISOString() ?? null,
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

/** O que o PUT grava: as metas, os pontos e as observações (o resto é do fechamento). */
export interface ValoresDoMes {
  metaPontos: number | null;
  metaInicios: number | null;
  metaAtivas: number | null;
  metaA3: number | null;
  pontos: number | null;
  observacoes: string | null;
}

/** O que o fechamento grava. Sem `pontos` (undefined), os pontos já gravados ficam como estão. */
export interface RealizadoDoMes {
  pontos?: number | null;
  inicios: number;
  ativas: number;
  a3: number;
}

const colunasDoMarco = {
  id: marco.id,
  nome: marco.nome,
  criterio: marco.criterio,
  dataAlvo: marco.dataAlvo,
  alcancadoEm: marco.alcancadoEm,
  observacoes: marco.observacoes,
  arquivadoEm: marco.arquivadoEm,
  criadoEm: marco.criadoEm,
  atualizadoEm: marco.atualizadoEm,
};

interface LinhaDoMarco extends Omit<Marco, 'arquivadoEm' | 'criadoEm' | 'atualizadoEm'> {
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

function paraMarco(linha: LinhaDoMarco): Marco {
  return {
    ...linha,
    arquivadoEm: linha.arquivadoEm?.toISOString() ?? null,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

export type ValoresDoMarco = Partial<
  Pick<typeof marco.$inferInsert, 'nome' | 'criterio' | 'dataAlvo' | 'alcancadoEm' | 'observacoes' | 'arquivadoEm'>
>;

@Injectable()
export class MetasRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  async buscarMes(tx: Transacao, contexto: ContextoDaUnidade, mes: string): Promise<MesDeMetas | undefined> {
    const [linha] = await tx
      .select(colunasDoMes)
      .from(mesDeMetas)
      .where(and(eq(mesDeMetas.unidadeId, contexto.unidadeId), eq(mesDeMetas.mes, diaUm(mes))))
      .limit(1);
    return linha ? paraMes(linha) : undefined;
  }

  /** Meses com algo gravado no intervalo (inclusive), do mais recente para trás. */
  async listarMeses(tx: Transacao, contexto: ContextoDaUnidade, de: string, ate: string): Promise<MesDeMetas[]> {
    const linhas = await tx
      .select(colunasDoMes)
      .from(mesDeMetas)
      .where(and(eq(mesDeMetas.unidadeId, contexto.unidadeId), between(mesDeMetas.mes, diaUm(de), diaUm(ate))))
      .orderBy(desc(mesDeMetas.mes))
      .limit(MAXIMO_DE_MESES_NO_HISTORICO);
    return linhas.map(paraMes);
  }

  /**
   * Grava as metas do mês (cria ou substitui). Devolve `undefined` se o mês estiver fechado: a condição do
   * `on conflict` impede a alteração na mesma instrução.
   */
  async gravarMes(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    mes: string,
    valores: ValoresDoMes,
  ): Promise<MesDeMetas | undefined> {
    const [linha] = await tx
      .insert(mesDeMetas)
      .values({
        ...valores,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        mes: diaUm(mes),
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .onConflictDoUpdate({
        target: [mesDeMetas.unidadeId, mesDeMetas.mes],
        set: { ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId },
        setWhere: isNull(mesDeMetas.fechadoEm),
      })
      .returning(colunasDoMes);
    return linha ? paraMes(linha) : undefined;
  }

  /** Fecha o mês com o realizado confirmado. Devolve `undefined` se ele já estava fechado. */
  async fecharMes(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    mes: string,
    realizado: RealizadoDoMes,
  ): Promise<MesDeMetas | undefined> {
    const fechamento = { ...realizado, fechadoEm: sql`now()`, fechadoPor: contexto.usuarioId };
    const [linha] = await tx
      .insert(mesDeMetas)
      .values({
        ...fechamento,
        unidadeId: contexto.unidadeId,
        mes: diaUm(mes),
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .onConflictDoUpdate({
        target: [mesDeMetas.unidadeId, mesDeMetas.mes],
        set: { ...fechamento, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId },
        setWhere: isNull(mesDeMetas.fechadoEm),
      })
      .returning(colunasDoMes);
    return linha ? paraMes(linha) : undefined;
  }

  /** Reabre o mês fechado: os realizados do fechamento voltam a vazio (o histórico guarda os anteriores). */
  async reabrirMes(tx: Transacao, contexto: ContextoDaUnidade, mes: string): Promise<MesDeMetas | undefined> {
    const [linha] = await tx
      .update(mesDeMetas)
      .set({
        inicios: null,
        ativas: null,
        a3: null,
        fechadoEm: null,
        fechadoPor: null,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(
        and(
          eq(mesDeMetas.unidadeId, contexto.unidadeId),
          eq(mesDeMetas.mes, diaUm(mes)),
          isNotNull(mesDeMetas.fechadoEm),
        ),
      )
      .returning(colunasDoMes);
    return linha ? paraMes(linha) : undefined;
  }

  /** Trava a lista de marcos da unidade até o fim da transação: o limite por unidade não se atropela. */
  async travarMarcos(tx: Transacao, contexto: ContextoDaUnidade): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`marco:${contexto.unidadeId}`}, 0))`);
  }

  /** Quantos marcos a unidade tem, arquivados inclusive. */
  async contarMarcos(tx: Transacao, contexto: ContextoDaUnidade): Promise<number> {
    const [linha] = await tx.select({ total: count() }).from(marco).where(eq(marco.unidadeId, contexto.unidadeId));
    return linha?.total ?? 0;
  }

  async listarMarcos(tx: Transacao, contexto: ContextoDaUnidade, filtros: ListarMarcosQueryValidada): Promise<Marco[]> {
    const condicoes: (SQL | undefined)[] = [eq(marco.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativos') condicoes.push(isNull(marco.arquivadoEm));
    if (filtros.situacao === 'arquivados') condicoes.push(isNotNull(marco.arquivadoEm));
    const linhas = await tx
      .select(colunasDoMarco)
      .from(marco)
      .where(and(...condicoes))
      // Pela data-alvo (sem data no fim) e, na mesma data, pela ordem de criação.
      .orderBy(sql`${marco.dataAlvo} asc nulls last`, asc(marco.criadoEm), asc(marco.id))
      .limit(MAXIMO_DE_MARCOS_POR_UNIDADE);
    return linhas.map(paraMarco);
  }

  async buscarMarco(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Marco | undefined> {
    const [linha] = await tx
      .select(colunasDoMarco)
      .from(marco)
      .where(and(eq(marco.unidadeId, contexto.unidadeId), eq(marco.id, id)))
      .limit(1);
    return linha ? paraMarco(linha) : undefined;
  }

  /** Lê o arquivamento e TRAVA a linha até o fim da transação. */
  async bloquearMarco(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ arquivado: boolean } | undefined> {
    const [linha] = await tx
      .select({ arquivadoEm: marco.arquivadoEm })
      .from(marco)
      .where(and(eq(marco.unidadeId, contexto.unidadeId), eq(marco.id, id)))
      .for('update');
    return linha ? { arquivado: linha.arquivadoEm !== null } : undefined;
  }

  async inserirMarco(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    valores: ValoresDoMarco & { nome: string },
  ): Promise<Marco> {
    const [linha] = await tx
      .insert(marco)
      .values({
        ...valores,
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning(colunasDoMarco);
    if (!linha) throw new Error('Marco criado não foi devolvido pelo banco.');
    return paraMarco(linha);
  }

  async atualizarMarco(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: ValoresDoMarco,
  ): Promise<Marco | undefined> {
    const [linha] = await tx
      .update(marco)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(marco.unidadeId, contexto.unidadeId), eq(marco.id, id)))
      .returning(colunasDoMarco);
    return linha ? paraMarco(linha) : undefined;
  }
}
