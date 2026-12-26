/**
 * Acesso a dados das tarefas. Mesmo padrão dos outros serviços: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta.
 *
 * "Hoje" e "mês" são calculados no PRÓPRIO banco, no fuso da unidade: lista, filtro de vencidas e resumo usam
 * a mesma referência.
 */
import { Injectable } from '@nestjs/common';
import {
  ESTADOS_ABERTOS,
  FUSO_HORARIO_DA_UNIDADE,
  PRIORIDADES_DA_TAREFA,
  type AtualizarTarefaValidada,
  type COLUNAS_ORDENAVEIS_DE_TAREFAS,
  type CriarTarefaValidada,
  type EstadoDaTarefa,
  type ListarTarefasQueryValidada,
  type Pagina,
  type PrioridadeDaTarefa,
  type ResumoTarefas,
  type Tarefa,
  type TipoDeVinculo,
} from '@central/contratos';
import { Banco, ordenarPela, posicaoNaLista, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, eq, gte, ilike, inArray, lt, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { tarefa } from './tarefas.schema.js';

/** Hoje (date) no fuso da unidade. O fuso vai como parâmetro, nunca concatenado. */
export const HOJE = sql`(now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text)::date`;
const INICIO_DO_MES = sql`(date_trunc('month', now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text))::date`;

export const aberta = inArray(tarefa.estado, [...ESTADOS_ABERTOS]);
export const vencida = and(aberta, lt(tarefa.prazo, HOJE));

/** Conta as linhas que atendem à condição (o count do PostgreSQL vem como texto; vira número). */
const contarSe = (condicao: SQL | undefined) => sql<number>`count(*) filter (where ${condicao})`.mapWith(Number);

/** Escapa curingas do LIKE (% e _) para que a busca seja literal. */
function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

/** Colunas da tarefa como a API devolve (também usadas pelo checklist do passo a passo). */
export const colunasDaTarefa = {
  id: tarefa.id,
  titulo: tarefa.titulo,
  descricao: tarefa.descricao,
  prioridade: tarefa.prioridade,
  estado: tarefa.estado,
  prazo: tarefa.prazo,
  vencida: sql<boolean>`coalesce(${vencida}, false)`,
  responsavelId: tarefa.responsavelId,
  responsavelConsultoraId: tarefa.responsavelConsultoraId,
  acompanhanteId: tarefa.acompanhanteId,
  vinculoTipo: tarefa.vinculoTipo,
  vinculoId: tarefa.vinculoId,
  aplicacaoDeRoteiroId: tarefa.aplicacaoDeRoteiroId,
  resultado: tarefa.resultado,
  concluidaEm: tarefa.concluidaEm,
  criadoEm: tarefa.criadoEm,
  atualizadoEm: tarefa.atualizadoEm,
};

export interface LinhaDaTarefa {
  id: string;
  titulo: string;
  descricao: string | null;
  prioridade: string;
  estado: string;
  prazo: string | null;
  vencida: boolean;
  responsavelId: string | null;
  responsavelConsultoraId: string | null;
  acompanhanteId: string | null;
  vinculoTipo: string | null;
  vinculoId: string | null;
  aplicacaoDeRoteiroId: string | null;
  resultado: string | null;
  concluidaEm: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

export function paraTarefa(linha: LinhaDaTarefa): Tarefa {
  return {
    id: linha.id,
    titulo: linha.titulo,
    descricao: linha.descricao,
    prioridade: linha.prioridade as PrioridadeDaTarefa,
    estado: linha.estado as EstadoDaTarefa,
    prazo: linha.prazo,
    vencida: linha.vencida,
    responsavelId: linha.responsavelId,
    responsavelConsultoraId: linha.responsavelConsultoraId,
    acompanhanteId: linha.acompanhanteId,
    vinculo:
      linha.vinculoTipo && linha.vinculoId ? { tipo: linha.vinculoTipo as TipoDeVinculo, id: linha.vinculoId } : null,
    aplicacaoDeRoteiroId: linha.aplicacaoDeRoteiroId,
    resultado: linha.resultado,
    concluidaEm: linha.concluidaEm,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

/** Vínculo do contrato ({ tipo, id } | null | undefined) para as duas colunas da tabela. */
export function colunasDoVinculo(vinculo: CriarTarefaValidada['vinculo']) {
  if (vinculo === undefined) return {};
  return { vinculoTipo: vinculo?.tipo ?? null, vinculoId: vinculo?.id ?? null };
}

/**
 * O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. A
 * prioridade segue a ordem do contrato (alta, média, baixa): no crescente, a alta vem primeiro.
 */
const ordenaveis = {
  prazo: tarefa.prazo,
  prioridade: posicaoNaLista(tarefa.prioridade, PRIORIDADES_DA_TAREFA),
  titulo: tarefa.titulo,
} satisfies Record<(typeof COLUNAS_ORDENAVEIS_DE_TAREFAS)[number], SQLWrapper>;

@Injectable()
export class TarefasRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Tarefa | undefined> {
    const [linha] = await tx
      .select(colunasDaTarefa)
      .from(tarefa)
      .where(and(eq(tarefa.unidadeId, contexto.unidadeId), eq(tarefa.id, id)))
      .limit(1);
    return linha ? paraTarefa(linha) : undefined;
  }

  /**
   * A aplicação do passo a passo de que a tarefa é etapa: `null` se a tarefa é avulsa, `undefined` se a tarefa não
   * existe na unidade. Lê sem travar: a coluna não muda depois de criada (a aplicação não tem UPDATE nela).
   */
  async aplicacaoDaTarefa(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<string | null | undefined> {
    const [linha] = await tx
      .select({ aplicacaoDeRoteiroId: tarefa.aplicacaoDeRoteiroId })
      .from(tarefa)
      .where(and(eq(tarefa.unidadeId, contexto.unidadeId), eq(tarefa.id, id)))
      .limit(1);
    return linha ? linha.aplicacaoDeRoteiroId : undefined;
  }

  /** Lê o estado e BLOQUEIA a linha até o fim da transação: alterações simultâneas acontecem uma por vez. */
  async bloquear(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<EstadoDaTarefa | undefined> {
    const [linha] = await tx
      .select({ estado: tarefa.estado })
      .from(tarefa)
      .where(and(eq(tarefa.unidadeId, contexto.unidadeId), eq(tarefa.id, id)))
      .for('update');
    return linha?.estado as EstadoDaTarefa | undefined;
  }

  async listar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarTarefasQueryValidada,
  ): Promise<Pagina<Tarefa>> {
    const condicoes: (SQL | undefined)[] = [eq(tarefa.unidadeId, contexto.unidadeId)];
    if (filtros.estado === 'abertas') condicoes.push(aberta);
    else if (filtros.estado !== 'todas') condicoes.push(eq(tarefa.estado, filtros.estado));
    if (filtros.prioridade) condicoes.push(eq(tarefa.prioridade, filtros.prioridade));
    if (filtros.responsavel) {
      // "eu" é a pessoa do token, nunca um valor que o cliente escolhe.
      condicoes.push(eq(tarefa.responsavelId, filtros.responsavel === 'eu' ? contexto.usuarioId : filtros.responsavel));
    }
    if (filtros.vencidas) condicoes.push(vencida);
    if (filtros.vinculoTipo && filtros.vinculoId) {
      condicoes.push(eq(tarefa.vinculoTipo, filtros.vinculoTipo), eq(tarefa.vinculoId, filtros.vinculoId));
    }
    if (filtros.busca) {
      const padrao = `%${escaparLike(filtros.busca)}%`;
      condicoes.push(or(ilike(tarefa.titulo, padrao), ilike(tarefa.descricao, padrao)));
    }
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(tarefa).where(filtro);
    // A coluna pedida vem primeiro. A ordem de sempre desempata: prazo mais próximo primeiro (as vencidas no topo),
    // depois a prioridade mais alta; o id deixa a paginação estável.
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];
    const linhas = await tx
      .select(colunasDaTarefa)
      .from(tarefa)
      .where(filtro)
      .orderBy(
        ...pedida,
        sql`${tarefa.prazo} asc nulls last`,
        sql`case ${tarefa.prioridade} when 'alta' then 0 when 'media' then 1 else 2 end`,
        asc(tarefa.titulo),
        asc(tarefa.id),
      )
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: linhas.map(paraTarefa),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  async inserir(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: CriarTarefaValidada & { responsavelId: string | null },
  ): Promise<Tarefa> {
    const { vinculo, ...resto } = dados;
    const [criada] = await tx
      .insert(tarefa)
      .values({
        ...resto,
        ...colunasDoVinculo(vinculo),
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: tarefa.id });
    const tarefaCriada = criada && (await this.buscar(tx, contexto, criada.id));
    if (!tarefaCriada) throw new Error('Tarefa criada não foi encontrada na mesma transação.');
    return tarefaCriada;
  }

  /**
   * Edição pelos campos do contrato (o vínculo vira as duas colunas da tabela). Informar uma responsável tira a outra:
   * a tarefa tem uma só (CHECK `tarefa_um_responsavel`).
   */
  atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarTarefaValidada,
  ): Promise<Tarefa | undefined> {
    const { vinculo, ...resto } = dados;
    const responsavel = {
      ...(dados.responsavelId && dados.responsavelConsultoraId === undefined ? { responsavelConsultoraId: null } : {}),
      ...(dados.responsavelConsultoraId && dados.responsavelId === undefined ? { responsavelId: null } : {}),
    };
    return this.gravar(tx, contexto, id, { ...resto, ...responsavel, ...colunasDoVinculo(vinculo) });
  }

  /** Conclusão: estado, resultado e dia juntos (o CHECK do banco exige os três coerentes). */
  concluir(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    conclusao: { resultado: string | null; concluidaEm: string },
  ): Promise<Tarefa | undefined> {
    return this.gravar(tx, contexto, id, { estado: 'concluida', ...conclusao });
  }

  /** Reabertura: volta a pendente e limpa resultado e dia (o histórico de alterações guarda os anteriores). */
  reabrir(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Tarefa | undefined> {
    return this.gravar(tx, contexto, id, { estado: 'pendente', resultado: null, concluidaEm: null });
  }

  private async gravar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: Partial<typeof tarefa.$inferInsert>,
  ): Promise<Tarefa | undefined> {
    const [atualizada] = await tx
      .update(tarefa)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(tarefa.unidadeId, contexto.unidadeId), eq(tarefa.id, id)))
      .returning({ id: tarefa.id });
    return atualizada ? this.buscar(tx, contexto, atualizada.id) : undefined;
  }

  /**
   * Indicadores do painel. As consultas vão uma depois da outra, nunca com Promise.all: a transação tem uma
   * conexão só, e o driver pg não aceita consultas simultâneas na mesma conexão (avisa no 8 e recusa no 9).
   */
  async resumo(tx: Transacao, contexto: ContextoDaUnidade): Promise<ResumoTarefas> {
    const daUnidade = eq(tarefa.unidadeId, contexto.unidadeId);
    const porEstado = await tx
      .select({ estado: tarefa.estado, quantidade: count() })
      .from(tarefa)
      .where(daUnidade)
      .groupBy(tarefa.estado)
      .orderBy(asc(tarefa.estado));
    // Os três contadores numa leitura só da tabela.
    const [indicadores] = await tx
      .select({
        vencidas: contarSe(vencida),
        vencemHoje: contarSe(and(aberta, eq(tarefa.prazo, HOJE))),
        concluidasNoMes: contarSe(and(eq(tarefa.estado, 'concluida'), gte(tarefa.concluidaEm, INICIO_DO_MES))),
      })
      .from(tarefa)
      .where(daUnidade);
    const estados = porEstado.map((linha) => ({
      estado: linha.estado as EstadoDaTarefa,
      quantidade: linha.quantidade,
    }));
    return {
      abertas: estados
        .filter((linha) => (ESTADOS_ABERTOS as readonly string[]).includes(linha.estado))
        .reduce((soma, linha) => soma + linha.quantidade, 0),
      vencidas: indicadores?.vencidas ?? 0,
      vencemHoje: indicadores?.vencemHoje ?? 0,
      concluidasNoMes: indicadores?.concluidasNoMes ?? 0,
      porEstado: estados,
    };
  }
}
