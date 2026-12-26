/**
 * Acesso a dados do Passo a passo. Mesmo padrão dos outros módulos: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta.
 *
 * - As etapas do roteiro são lidas com a linha TRAVADA (`bloquearRoteiro`, `for update`) e regravadas inteiras, como
 *   nas trilhas: duas alterações ao mesmo tempo acontecem uma depois da outra, e nenhuma se perde.
 * - A aplicação é travada ANTES das tarefas dela, sempre nesta ordem (cancelar, concluir e reabrir etapa): duas
 *   operações no mesmo passo a passo esperam uma pela outra, sem impasse.
 * - O progresso é calculado das tarefas na leitura, nunca gravado.
 */
import { Injectable } from '@nestjs/common';
import {
  ESTADOS_ABERTOS,
  MAXIMO_DE_APLICACOES_NA_LISTA,
  type EstadoDaAplicacao,
  type EtapaDoRoteiro,
  type ListarAplicacoesQueryValidada,
  type ListarRoteirosQueryValidada,
  type MotivoDoCancelamentoDaAplicacao,
  type ResumoDaAplicacao,
  type Roteiro,
  type Tarefa,
  type TipoDeVinculo,
  type Vinculo,
} from '@central/contratos';
import { Banco, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, desc, eq, inArray, isNull, isNotNull, sql, type SQL } from 'drizzle-orm';
import { aberta, colunasDaTarefa, HOJE, paraTarefa } from '../tarefas/tarefas.repository.js';
import { tarefa } from '../tarefas/tarefas.schema.js';
import { aplicacaoDeRoteiro, roteiro } from './roteiros.schema.js';

/**
 * Aplicações ativas de cada roteiro (subconsulta correlacionada; o RLS vale também aqui). Os nomes vão escritos por
 * extenso: dentro do select, o drizzle escreve as colunas sem a tabela.
 */
const aplicacoesAtivas = sql<number>`(
  select count(*)::int from aplicacao_de_roteiro as a
  where a.unidade_id = "roteiro"."unidade_id" and a.roteiro_id = "roteiro"."id" and a.estado = 'ativa'
)`;

const colunasDoRoteiro = {
  id: roteiro.id,
  nome: roteiro.nome,
  descricao: roteiro.descricao,
  etapas: roteiro.etapas,
  aplicacoesAtivas,
  arquivadoEm: roteiro.arquivadoEm,
  criadoEm: roteiro.criadoEm,
  atualizadoEm: roteiro.atualizadoEm,
};

/** Conta as etapas (tarefas) da aplicação que atendem à condição. */
const etapasDaAplicacao = (condicao?: SQL) =>
  sql<number>`(
    select count(*)::int from tarefa as t
    where t.unidade_id = "aplicacao_de_roteiro"."unidade_id" and t.aplicacao_de_roteiro_id = "aplicacao_de_roteiro"."id"
    ${condicao ? sql`and ${condicao}` : sql``}
  )`;

const ABERTOS_SQL = sql.raw(ESTADOS_ABERTOS.map((estado) => `'${estado}'`).join(', '));

const colunasDaAplicacao = {
  id: aplicacaoDeRoteiro.id,
  roteiroId: aplicacaoDeRoteiro.roteiroId,
  nomeDoRoteiro: roteiro.nome,
  vinculoTipo: aplicacaoDeRoteiro.vinculoTipo,
  vinculoId: aplicacaoDeRoteiro.vinculoId,
  inicio: aplicacaoDeRoteiro.inicio,
  estado: aplicacaoDeRoteiro.estado,
  concluidaEm: aplicacaoDeRoteiro.concluidaEm,
  canceladaEm: aplicacaoDeRoteiro.canceladaEm,
  motivoDoCancelamento: aplicacaoDeRoteiro.motivoDoCancelamento,
  total: etapasDaAplicacao(),
  concluidas: etapasDaAplicacao(sql`t.estado = 'concluida'`),
  vencidas: etapasDaAplicacao(sql`t.estado in (${ABERTOS_SQL}) and t.prazo < ${HOJE}`),
  criadoEm: aplicacaoDeRoteiro.criadoEm,
  atualizadoEm: aplicacaoDeRoteiro.atualizadoEm,
};

interface LinhaDaAplicacao {
  id: string;
  roteiroId: string;
  nomeDoRoteiro: string;
  vinculoTipo: string | null;
  vinculoId: string | null;
  inicio: string;
  estado: string;
  concluidaEm: Date | null;
  canceladaEm: Date | null;
  motivoDoCancelamento: string | null;
  total: number;
  concluidas: number;
  vencidas: number;
  criadoEm: Date;
  atualizadoEm: Date;
}

function paraResumo(linha: LinhaDaAplicacao): ResumoDaAplicacao {
  return {
    id: linha.id,
    roteiroId: linha.roteiroId,
    nomeDoRoteiro: linha.nomeDoRoteiro,
    vinculo:
      linha.vinculoTipo && linha.vinculoId ? { tipo: linha.vinculoTipo as TipoDeVinculo, id: linha.vinculoId } : null,
    inicio: linha.inicio,
    estado: linha.estado as EstadoDaAplicacao,
    concluidaEm: linha.concluidaEm?.toISOString() ?? null,
    canceladaEm: linha.canceladaEm?.toISOString() ?? null,
    motivoDoCancelamento: linha.motivoDoCancelamento as MotivoDoCancelamentoDaAplicacao | null,
    progresso: { total: linha.total, concluidas: linha.concluidas, vencidas: linha.vencidas },
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

function paraRoteiro(linha: {
  id: string;
  nome: string;
  descricao: string | null;
  etapas: EtapaDoRoteiro[];
  aplicacoesAtivas: number;
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
}): Roteiro {
  return {
    ...linha,
    arquivadoEm: linha.arquivadoEm?.toISOString() ?? null,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

export type ValoresDoRoteiro = Partial<
  Pick<typeof roteiro.$inferInsert, 'nome' | 'descricao' | 'etapas' | 'arquivadoEm'>
>;

/** Uma etapa aplicada: a tarefa que nasce dela. */
export interface NovaEtapaAplicada {
  titulo: string;
  prazo: string;
  responsavelId: string | null;
  responsavelConsultoraId: string | null;
  acompanhanteId: string | null;
}

/** Estado e pessoa da aplicação, lidos com a linha travada. */
export interface AplicacaoTravada {
  estado: EstadoDaAplicacao;
  vinculo: Vinculo | null;
}

@Injectable()
export class RoteirosRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  // ---------------------------------------------------------------- roteiros

  /** Trava a lista de roteiros da unidade até o fim da transação: o limite por unidade não se atropela. */
  async travarRoteiros(tx: Transacao, contexto: ContextoDaUnidade): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`roteiro:${contexto.unidadeId}`}, 0))`);
  }

  /** Quantos roteiros a unidade tem, arquivados inclusive. */
  async contarRoteiros(tx: Transacao, contexto: ContextoDaUnidade): Promise<number> {
    const [linha] = await tx.select({ total: count() }).from(roteiro).where(eq(roteiro.unidadeId, contexto.unidadeId));
    return linha?.total ?? 0;
  }

  async listarRoteiros(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarRoteirosQueryValidada,
  ): Promise<Roteiro[]> {
    const condicoes: (SQL | undefined)[] = [eq(roteiro.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativos') condicoes.push(isNull(roteiro.arquivadoEm));
    if (filtros.situacao === 'arquivados') condicoes.push(isNotNull(roteiro.arquivadoEm));
    const linhas = await tx
      .select(colunasDoRoteiro)
      .from(roteiro)
      .where(and(...condicoes))
      .orderBy(asc(sql`lower(${roteiro.nome})`), asc(roteiro.id));
    return linhas.map(paraRoteiro);
  }

  async buscarRoteiro(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Roteiro | undefined> {
    const [linha] = await tx
      .select(colunasDoRoteiro)
      .from(roteiro)
      .where(and(eq(roteiro.unidadeId, contexto.unidadeId), eq(roteiro.id, id)))
      .limit(1);
    return linha ? paraRoteiro(linha) : undefined;
  }

  /** Lê as etapas e o arquivamento e TRAVA a linha até o fim da transação. */
  async bloquearRoteiro(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ etapas: EtapaDoRoteiro[]; arquivado: boolean } | undefined> {
    const [linha] = await tx
      .select({ etapas: roteiro.etapas, arquivadoEm: roteiro.arquivadoEm })
      .from(roteiro)
      .where(and(eq(roteiro.unidadeId, contexto.unidadeId), eq(roteiro.id, id)))
      .for('update');
    return linha ? { etapas: linha.etapas, arquivado: linha.arquivadoEm !== null } : undefined;
  }

  async inserirRoteiro(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: { nome: string; descricao: string | null },
  ): Promise<string> {
    const [criado] = await tx
      .insert(roteiro)
      .values({
        ...dados,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: roteiro.id });
    if (!criado) throw new Error('Roteiro criado não foi devolvido pelo banco.');
    return criado.id;
  }

  async atualizarRoteiro(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: ValoresDoRoteiro,
  ): Promise<void> {
    await tx
      .update(roteiro)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(roteiro.unidadeId, contexto.unidadeId), eq(roteiro.id, id)));
  }

  // ---------------------------------------------------------------- aplicações

  /** Cria a aplicação e uma tarefa por etapa, na ordem das etapas, na mesma transação. */
  async inserirAplicacao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: { roteiroId: string; vinculo: Vinculo | null; inicio: string; etapas: NovaEtapaAplicada[] },
  ): Promise<string> {
    const vinculo = { vinculoTipo: dados.vinculo?.tipo ?? null, vinculoId: dados.vinculo?.id ?? null };
    const [criada] = await tx
      .insert(aplicacaoDeRoteiro)
      .values({
        roteiroId: dados.roteiroId,
        ...vinculo,
        inicio: dados.inicio,
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: aplicacaoDeRoteiro.id });
    if (!criada) throw new Error('Aplicação criada não foi devolvida pelo banco.');
    await tx.insert(tarefa).values(
      dados.etapas.map((etapa, posicao) => ({
        ...etapa,
        ...vinculo,
        aplicacaoDeRoteiroId: criada.id,
        posicaoNoRoteiro: posicao,
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })),
    );
    return criada.id;
  }

  /** Lê o estado e a pessoa e TRAVA a aplicação até o fim da transação (antes de travar qualquer tarefa dela). */
  async bloquearAplicacao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<AplicacaoTravada | undefined> {
    const [linha] = await tx
      .select({
        estado: aplicacaoDeRoteiro.estado,
        vinculoTipo: aplicacaoDeRoteiro.vinculoTipo,
        vinculoId: aplicacaoDeRoteiro.vinculoId,
      })
      .from(aplicacaoDeRoteiro)
      .where(and(eq(aplicacaoDeRoteiro.unidadeId, contexto.unidadeId), eq(aplicacaoDeRoteiro.id, id)))
      .for('update');
    if (!linha) return undefined;
    return {
      estado: linha.estado as EstadoDaAplicacao,
      vinculo:
        linha.vinculoTipo && linha.vinculoId ? { tipo: linha.vinculoTipo as TipoDeVinculo, id: linha.vinculoId } : null,
    };
  }

  async listarAplicacoes(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarAplicacoesQueryValidada,
  ): Promise<ResumoDaAplicacao[]> {
    const condicoes: (SQL | undefined)[] = [eq(aplicacaoDeRoteiro.unidadeId, contexto.unidadeId)];
    if (filtros.estado !== 'todas') condicoes.push(eq(aplicacaoDeRoteiro.estado, filtros.estado));
    if (filtros.roteiroId) condicoes.push(eq(aplicacaoDeRoteiro.roteiroId, filtros.roteiroId));
    if (filtros.vinculoTipo === 'unidade') {
      condicoes.push(isNull(aplicacaoDeRoteiro.vinculoTipo));
    } else if (filtros.vinculoTipo && filtros.vinculoId) {
      condicoes.push(
        eq(aplicacaoDeRoteiro.vinculoTipo, filtros.vinculoTipo),
        eq(aplicacaoDeRoteiro.vinculoId, filtros.vinculoId),
      );
    }
    const linhas = await this.selecionarAplicacoes(tx)
      .where(and(...condicoes))
      .orderBy(desc(aplicacaoDeRoteiro.criadoEm), desc(aplicacaoDeRoteiro.id))
      .limit(MAXIMO_DE_APLICACOES_NA_LISTA);
    return linhas.map(paraResumo);
  }

  async buscarAplicacao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<(ResumoDaAplicacao & { etapas: Tarefa[] }) | undefined> {
    const [linha] = await this.selecionarAplicacoes(tx)
      .where(and(eq(aplicacaoDeRoteiro.unidadeId, contexto.unidadeId), eq(aplicacaoDeRoteiro.id, id)))
      .limit(1);
    if (!linha) return undefined;
    // Uma consulta depois da outra: a transação tem uma conexão só.
    const etapas = await tx
      .select(colunasDaTarefa)
      .from(tarefa)
      .where(and(eq(tarefa.unidadeId, contexto.unidadeId), eq(tarefa.aplicacaoDeRoteiroId, id)))
      .orderBy(asc(tarefa.posicaoNoRoteiro));
    return { ...paraResumo(linha), etapas: etapas.map(paraTarefa) };
  }

  /** Quantas etapas da aplicação ainda estão em aberto. */
  async contarEtapasAbertas(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<number> {
    const [linha] = await tx
      .select({ total: count() })
      .from(tarefa)
      .where(and(eq(tarefa.unidadeId, contexto.unidadeId), eq(tarefa.aplicacaoDeRoteiroId, id), aberta));
    return linha?.total ?? 0;
  }

  /** Muda o andamento: concluída (com a data) ou de volta para ativa. */
  async mudarAndamento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    estado: 'ativa' | 'concluida',
  ): Promise<void> {
    await tx
      .update(aplicacaoDeRoteiro)
      .set({
        estado,
        concluidaEm: estado === 'concluida' ? sql`now()` : null,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(aplicacaoDeRoteiro.unidadeId, contexto.unidadeId), eq(aplicacaoDeRoteiro.id, id)));
  }

  /** Cancela a aplicação: as etapas em aberto viram canceladas; as concluídas ficam como estão. */
  async cancelarAplicacao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    motivo: MotivoDoCancelamentoDaAplicacao,
  ): Promise<void> {
    await tx
      .update(tarefa)
      .set({ estado: 'cancelada', atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(
        and(
          eq(tarefa.unidadeId, contexto.unidadeId),
          eq(tarefa.aplicacaoDeRoteiroId, id),
          inArray(tarefa.estado, [...ESTADOS_ABERTOS]),
        ),
      );
    await tx
      .update(aplicacaoDeRoteiro)
      .set({
        estado: 'cancelada',
        canceladaEm: sql`now()`,
        motivoDoCancelamento: motivo,
        canceladaPor: contexto.usuarioId,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(aplicacaoDeRoteiro.unidadeId, contexto.unidadeId), eq(aplicacaoDeRoteiro.id, id)));
  }

  /** A aplicação com o nome do roteiro de origem (mesma unidade: a FK composta garante). */
  private selecionarAplicacoes(tx: Transacao) {
    return tx
      .select(colunasDaAplicacao)
      .from(aplicacaoDeRoteiro)
      .innerJoin(
        roteiro,
        and(eq(roteiro.unidadeId, aplicacaoDeRoteiro.unidadeId), eq(roteiro.id, aplicacaoDeRoteiro.roteiroId)),
      )
      .$dynamic();
  }
}
