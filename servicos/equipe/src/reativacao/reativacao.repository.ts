/**
 * Acesso a dados da reativação (tela 04). Mesmo padrão dos potenciais: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta (defesa em profundidade).
 *
 * - Uma consulta de cada vez na transação, nunca `Promise.all` no mesmo cliente: o driver pg trata consultas
 *   paralelas na mesma conexão como uso obsoleto, e elas rodariam em fila de qualquer jeito.
 * - "Hoje" e "mês" são calculados no PRÓPRIO banco, no fuso da unidade (FUSO_HORARIO_DA_UNIDADE).
 * - A base (consultoras elegíveis) é lida da tabela de consultoras direto no SQL, sem o módulo de consultoras:
 *   assim o cadastro chama a confirmação da reativação sem criar um ciclo entre os módulos (ADR 0025).
 */
import { Injectable } from '@nestjs/common';
import {
  FUSO_HORARIO_DA_UNIDADE,
  type AcompanhamentoDeReativacao,
  type COLUNAS_ORDENAVEIS_DA_BASE_DA_REATIVACAO,
  type AtualizarAcompanhamentoValidado,
  type EtapaDaReativacao,
  type IniciarAcompanhamentoValidado,
  type InteracaoDeReativacao,
  type ItemDaBaseDaReativacao,
  type ListarAcompanhamentosQueryValidada,
  type ListarBaseDaReativacaoQueryValidada,
  type Pagina,
  type RegistrarContatoDeReativacaoValidado,
  type ResumoDaReativacao,
  type SalvarConfiguracaoDaReativacaoValidada,
  type SituacaoDaReativacao,
} from '@central/contratos';
import { Banco, ordenarPela, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { consultora } from '../consultoras/consultoras.schema.js';
import { escaparLike } from '../consultoras/consultoras.repository.js';
import {
  acompanhamentoReativacao as acompanhamento,
  configuracaoReativacao,
  interacaoReativacao,
} from './reativacao.schema.js';

/** Hoje (date) no fuso da unidade. O fuso vai como parâmetro, nunca concatenado. */
const HOJE = sql`(now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text)::date`;
/** Início do mês corrente no fuso da unidade, como instante (timestamptz). */
const INICIO_DO_MES = sql`(date_trunc('month', now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text) at time zone ${FUSO_HORARIO_DA_UNIDADE}::text)`;

const emAndamento = eq(acompanhamento.situacao, 'em_andamento');
const atrasado = and(emAndamento, lt(acompanhamento.proximoContatoEm, HOJE));
/** O acompanhamento e a consultora dele (FK composta: sempre da mesma unidade). */
const daConsultora = and(
  eq(consultora.unidadeId, acompanhamento.unidadeId),
  eq(consultora.id, acompanhamento.consultoraId),
);

export interface ConfiguracaoLida {
  statusElegiveis: string[];
  statusAtivos: string[];
  /** null = a unidade ainda não salvou configuração (vale a padrão: listas vazias). */
  atualizadoEm: Date | null;
}

const colunasDoAcompanhamento = {
  id: acompanhamento.id,
  consultoraId: consultora.id,
  consultoraNome: consultora.nome,
  consultoraCodigoMk: consultora.codigoMk,
  consultoraStatusOficial: consultora.statusOficial,
  consultoraArquivadaEm: consultora.arquivadaEm,
  etapa: acompanhamento.etapa,
  situacao: acompanhamento.situacao,
  proximaAcao: acompanhamento.proximaAcao,
  proximoContatoEm: acompanhamento.proximoContatoEm,
  ultimoContatoEm: acompanhamento.ultimoContatoEm,
  retornoAtrasado: sql<boolean>`coalesce(${atrasado}, false)`,
  observacoes: acompanhamento.observacoes,
  iniciadoEm: acompanhamento.iniciadoEm,
  reativadaEm: acompanhamento.reativadaEm,
  statusConfirmado: acompanhamento.statusConfirmado,
  encerradaEm: acompanhamento.encerradaEm,
  motivoDoEncerramento: acompanhamento.motivoDoEncerramento,
  criadoEm: acompanhamento.criadoEm,
  atualizadoEm: acompanhamento.atualizadoEm,
};

interface LinhaDoAcompanhamento {
  id: string;
  consultoraId: string;
  consultoraNome: string;
  consultoraCodigoMk: string | null;
  consultoraStatusOficial: string | null;
  consultoraArquivadaEm: Date | null;
  etapa: string;
  situacao: string;
  proximaAcao: string | null;
  proximoContatoEm: string | null;
  ultimoContatoEm: string | null;
  retornoAtrasado: boolean;
  observacoes: string | null;
  iniciadoEm: Date;
  reativadaEm: Date | null;
  statusConfirmado: string | null;
  encerradaEm: Date | null;
  motivoDoEncerramento: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

function paraAcompanhamento(linha: LinhaDoAcompanhamento): AcompanhamentoDeReativacao {
  return {
    id: linha.id,
    consultora: {
      id: linha.consultoraId,
      nome: linha.consultoraNome,
      codigoMk: linha.consultoraCodigoMk,
      statusOficial: linha.consultoraStatusOficial,
      arquivada: linha.consultoraArquivadaEm !== null,
    },
    etapa: linha.etapa as EtapaDaReativacao,
    situacao: linha.situacao as SituacaoDaReativacao,
    proximaAcao: linha.proximaAcao,
    proximoContatoEm: linha.proximoContatoEm,
    ultimoContatoEm: linha.ultimoContatoEm,
    retornoAtrasado: linha.retornoAtrasado,
    observacoes: linha.observacoes,
    iniciadoEm: linha.iniciadoEm.toISOString(),
    reativadaEm: linha.reativadaEm?.toISOString() ?? null,
    statusConfirmado: linha.statusConfirmado,
    encerradaEm: linha.encerradaEm?.toISOString() ?? null,
    motivoDoEncerramento: linha.motivoDoEncerramento,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

function paraInteracao(linha: typeof interacaoReativacao.$inferSelect): InteracaoDeReativacao {
  return {
    id: linha.id,
    ocorridoEm: linha.ocorridoEm,
    canal: linha.canal as InteracaoDeReativacao['canal'],
    resultado: linha.resultado as InteracaoDeReativacao['resultado'],
    resposta: linha.resposta,
    etapaNova: linha.etapaNova as InteracaoDeReativacao['etapaNova'],
    proximaAcao: linha.proximaAcao,
    proximoContatoEm: linha.proximoContatoEm,
    registradaPor:
      linha.registradaPor && linha.registradaPorNome
        ? { id: linha.registradaPor, nome: linha.registradaPorNome }
        : null,
    criadoEm: linha.criadoEm.toISOString(),
  };
}

const paginaVazia = <T>(filtros: { pagina: number; tamanhoPagina: number }): Pagina<T> => ({
  itens: [],
  total: 0,
  pagina: filtros.pagina,
  tamanhoPagina: filtros.tamanhoPagina,
});

@Injectable()
export class ReativacaoRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  // ------------------------------------------------------------------ configuração

  async configuracao(tx: Transacao, contexto: ContextoDaUnidade): Promise<ConfiguracaoLida> {
    const [linha] = await tx
      .select({
        statusElegiveis: configuracaoReativacao.statusElegiveis,
        statusAtivos: configuracaoReativacao.statusAtivos,
        atualizadoEm: configuracaoReativacao.atualizadoEm,
      })
      .from(configuracaoReativacao)
      .where(eq(configuracaoReativacao.unidadeId, contexto.unidadeId))
      .limit(1);
    return linha ?? { statusElegiveis: [], statusAtivos: [], atualizadoEm: null };
  }

  /** Cria a configuração da unidade na primeira gravação e a substitui nas seguintes. */
  async salvarConfiguracao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: SalvarConfiguracaoDaReativacaoValidada,
  ): Promise<ConfiguracaoLida> {
    const [linha] = await tx
      .insert(configuracaoReativacao)
      .values({
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        statusElegiveis: dados.statusElegiveis,
        statusAtivos: dados.statusAtivos,
        atualizadoPor: contexto.usuarioId,
      })
      .onConflictDoUpdate({
        target: configuracaoReativacao.unidadeId,
        set: {
          statusElegiveis: dados.statusElegiveis,
          statusAtivos: dados.statusAtivos,
          atualizadoEm: sql`now()`,
          atualizadoPor: contexto.usuarioId,
        },
      })
      .returning({
        statusElegiveis: configuracaoReativacao.statusElegiveis,
        statusAtivos: configuracaoReativacao.statusAtivos,
        atualizadoEm: configuracaoReativacao.atualizadoEm,
      });
    if (!linha) throw new Error('Configuração gravada não foi devolvida pelo banco.');
    return linha;
  }

  // ------------------------------------------------------------------ base e resumo

  /** Consultoras não arquivadas com status entre os elegíveis, com o acompanhamento em andamento (se houver). */
  async listarBase(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    elegiveis: string[],
    filtros: ListarBaseDaReativacaoQueryValidada,
  ): Promise<Pagina<ItemDaBaseDaReativacao>> {
    // Sem status elegível configurado, a base é vazia por definição (decisão de 04/12/2026: nada é presumido).
    if (elegiveis.length === 0) return paginaVazia(filtros);

    const condicoes: (SQL | undefined)[] = [
      eq(consultora.unidadeId, contexto.unidadeId),
      isNull(consultora.arquivadaEm),
      inArray(consultora.statusOficial, elegiveis),
    ];
    if (filtros.status) condicoes.push(eq(consultora.statusOficial, filtros.status));
    if (filtros.acompanhamento === 'em_andamento') condicoes.push(isNotNull(acompanhamento.id));
    if (filtros.acompanhamento === 'sem_acompanhamento') condicoes.push(isNull(acompanhamento.id));
    if (filtros.atrasados) condicoes.push(atrasado);
    if (filtros.busca) {
      const padrao = `%${escaparLike(filtros.busca)}%`;
      condicoes.push(or(ilike(consultora.nome, padrao), ilike(consultora.codigoMk, padrao)));
    }
    const filtro = and(...condicoes);
    // Só o acompanhamento EM ANDAMENTO entra na junção: no máximo um por consultora (índice único parcial).
    const juncao = and(daConsultora, emAndamento);
    // Último contato em QUALQUER acompanhamento dela ("Último contato" da tela), em texto AAAA-MM-DD.
    const ultimoContato = sql<string | null>`(
      select max(anterior.ultimo_contato_em)::text from ${acompanhamento} anterior
      where anterior.unidade_id = ${consultora.unidadeId} and anterior.consultora_id = ${consultora.id}
    )`;

    /** O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. */
    const ordenaveis = {
      nome: consultora.nome,
      statusOficial: consultora.statusOficial,
      ultimoContatoEm: ultimoContato,
      proximoContatoEm: acompanhamento.proximoContatoEm,
    } satisfies Record<(typeof COLUNAS_ORDENAVEIS_DA_BASE_DA_REATIVACAO)[number], SQLWrapper>;
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];

    const [totalizacao] = await tx
      .select({ total: count() })
      .from(consultora)
      .leftJoin(acompanhamento, juncao)
      .where(filtro);
    // A coluna pedida vem primeiro. A ordem de sempre desempata: próximo contato mais antigo primeiro (os atrasados
    // no topo), sem acompanhamento no fim; o id deixa a paginação estável.
    const linhas = await tx
      .select({
        id: consultora.id,
        nome: consultora.nome,
        codigoMk: consultora.codigoMk,
        statusOficial: consultora.statusOficial,
        ultimoContatoEm: ultimoContato,
        acompanhamentoId: acompanhamento.id,
        etapa: acompanhamento.etapa,
        proximaAcao: acompanhamento.proximaAcao,
        proximoContatoEm: acompanhamento.proximoContatoEm,
        retornoAtrasado: sql<boolean>`coalesce(${atrasado}, false)`,
      })
      .from(consultora)
      .leftJoin(acompanhamento, juncao)
      .where(filtro)
      .orderBy(
        ...pedida,
        sql`${acompanhamento.proximoContatoEm} asc nulls last`,
        asc(consultora.nome),
        asc(consultora.id),
      )
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);

    return {
      itens: linhas.map((linha) => ({
        // O filtro da base só deixa passar status elegível (nunca nulo).
        consultora: {
          id: linha.id,
          nome: linha.nome,
          codigoMk: linha.codigoMk,
          statusOficial: linha.statusOficial ?? '',
        },
        ultimoContatoEm: linha.ultimoContatoEm,
        acompanhamento: linha.acompanhamentoId
          ? {
              id: linha.acompanhamentoId,
              etapa: linha.etapa as EtapaDaReativacao,
              proximaAcao: linha.proximaAcao,
              proximoContatoEm: linha.proximoContatoEm,
              retornoAtrasado: linha.retornoAtrasado,
            }
          : null,
      })),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  /** Indicadores da tela. Uma consulta de cada vez (ver o comentário do topo). */
  async resumo(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    configuracao: ConfiguracaoLida,
  ): Promise<Omit<ResumoDaReativacao, 'configurada'>> {
    let baseElegivel = 0;
    if (configuracao.statusElegiveis.length > 0) {
      const [base] = await tx
        .select({ quantidade: count() })
        .from(consultora)
        .where(
          and(
            eq(consultora.unidadeId, contexto.unidadeId),
            isNull(consultora.arquivadaEm),
            inArray(consultora.statusOficial, configuracao.statusElegiveis),
          ),
        );
      baseElegivel = base?.quantidade ?? 0;
    }
    const daUnidade = eq(acompanhamento.unidadeId, contexto.unidadeId);
    // Consultora arquivada saiu da equipe ativa: o acompanhamento dela não conta como "em contato".
    const [emContato] = await tx
      .select({ quantidade: count() })
      .from(acompanhamento)
      .innerJoin(consultora, daConsultora)
      .where(and(daUnidade, emAndamento, isNull(consultora.arquivadaEm)));
    const [atrasados] = await tx
      .select({ quantidade: count() })
      .from(acompanhamento)
      .innerJoin(consultora, daConsultora)
      .where(and(daUnidade, atrasado, isNull(consultora.arquivadaEm)));
    const [reativadas] = await tx
      .select({ quantidade: count() })
      .from(acompanhamento)
      .where(and(daUnidade, eq(acompanhamento.situacao, 'reativada'), gte(acompanhamento.reativadaEm, INICIO_DO_MES)));
    return {
      baseElegivel,
      emContato: emContato?.quantidade ?? 0,
      retornosAtrasados: atrasados?.quantidade ?? 0,
      reativadasNoMes: reativadas?.quantidade ?? 0,
    };
  }

  // ------------------------------------------------------------------ acompanhamentos

  private consulta(tx: Transacao) {
    return tx.select(colunasDoAcompanhamento).from(acompanhamento).innerJoin(consultora, daConsultora);
  }

  async buscar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<AcompanhamentoDeReativacao | undefined> {
    const [linha] = await this.consulta(tx)
      .where(and(eq(acompanhamento.unidadeId, contexto.unidadeId), eq(acompanhamento.id, id)))
      .limit(1);
    return linha ? paraAcompanhamento(linha) : undefined;
  }

  async listar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarAcompanhamentosQueryValidada,
  ): Promise<Pagina<AcompanhamentoDeReativacao>> {
    const condicoes: (SQL | undefined)[] = [eq(acompanhamento.unidadeId, contexto.unidadeId)];
    if (filtros.reativadasNoMes) {
      condicoes.push(eq(acompanhamento.situacao, 'reativada'), gte(acompanhamento.reativadaEm, INICIO_DO_MES));
    } else if (filtros.situacao !== 'todas') {
      condicoes.push(eq(acompanhamento.situacao, filtros.situacao));
    }
    if (filtros.consultoraId) condicoes.push(eq(acompanhamento.consultoraId, filtros.consultoraId));
    if (filtros.atrasados) condicoes.push(atrasado);
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(acompanhamento).where(filtro);
    // Em andamento: próximo contato mais antigo primeiro. Finalizados não têm próximo contato: os mais recentes antes.
    const linhas = await this.consulta(tx)
      .where(filtro)
      .orderBy(
        sql`${acompanhamento.proximoContatoEm} asc nulls last`,
        desc(acompanhamento.iniciadoEm),
        desc(acompanhamento.id),
      )
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: linhas.map(paraAcompanhamento),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  /**
   * O que a abertura de um acompanhamento precisa saber da consultora (só da unidade do contexto).
   *
   * Lê a consultora e TRAVA a linha em modo compartilhado (FOR SHARE) até o fim da transação. Sem a trava, o status
   * podia virar ativo entre esta leitura e a gravação do acompanhamento: a confirmação não acharia o acompanhamento,
   * que ainda não existia, e ele ficaria aberto para uma consultora já ativa. Com a trava, a gravação do status espera
   * o acompanhamento ser gravado e então o confirma; se a gravação vier antes, esta leitura espera e vê o status novo.
   */
  async consultoraDaUnidade(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    consultoraId: string,
  ): Promise<{ statusOficial: string | null; arquivada: boolean } | undefined> {
    const [linha] = await tx
      .select({ statusOficial: consultora.statusOficial, arquivadaEm: consultora.arquivadaEm })
      .from(consultora)
      .where(and(eq(consultora.unidadeId, contexto.unidadeId), eq(consultora.id, consultoraId)))
      .limit(1)
      .for('share');
    return linha ? { statusOficial: linha.statusOficial, arquivada: linha.arquivadaEm !== null } : undefined;
  }

  /**
   * Lê e BLOQUEIA o acompanhamento até o fim da transação. Um contato e uma confirmação simultâneos passam a
   * acontecer um depois do outro, e o segundo vê o resultado do primeiro.
   */
  async bloquear(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ id: string; situacao: SituacaoDaReativacao } | undefined> {
    const [linha] = await tx
      .select({ id: acompanhamento.id, situacao: acompanhamento.situacao })
      .from(acompanhamento)
      .where(and(eq(acompanhamento.unidadeId, contexto.unidadeId), eq(acompanhamento.id, id)))
      .for('update');
    return linha ? { id: linha.id, situacao: linha.situacao as SituacaoDaReativacao } : undefined;
  }

  /** O acompanhamento em andamento da consultora (no máximo um), bloqueado para a confirmação. */
  async bloquearEmAndamentoDaConsultora(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    consultoraId: string,
  ): Promise<{ id: string } | undefined> {
    const [linha] = await tx
      .select({ id: acompanhamento.id })
      .from(acompanhamento)
      .where(
        and(
          eq(acompanhamento.unidadeId, contexto.unidadeId),
          eq(acompanhamento.consultoraId, consultoraId),
          emAndamento,
        ),
      )
      .for('update');
    return linha;
  }

  /** Acompanhamentos em andamento cuja consultora JÁ está com um dos status ativos (bloqueados para confirmar). */
  async emAndamentoComStatusAtivo(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    ativos: string[],
  ): Promise<{ id: string; consultoraId: string; statusOficial: string }[]> {
    if (ativos.length === 0) return [];
    const linhas = await tx
      .select({
        id: acompanhamento.id,
        consultoraId: acompanhamento.consultoraId,
        statusOficial: consultora.statusOficial,
      })
      .from(acompanhamento)
      .innerJoin(consultora, daConsultora)
      .where(
        and(eq(acompanhamento.unidadeId, contexto.unidadeId), emAndamento, inArray(consultora.statusOficial, ativos)),
      )
      .for('update', { of: acompanhamento });
    return linhas.flatMap((linha) => (linha.statusOficial ? [{ ...linha, statusOficial: linha.statusOficial }] : []));
  }

  async inserir(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: IniciarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao> {
    const [criado] = await tx
      .insert(acompanhamento)
      .values({
        unidadeId: contexto.unidadeId,
        consultoraId: dados.consultoraId,
        etapa: dados.etapa,
        proximaAcao: dados.proximaAcao ?? null,
        proximoContatoEm: dados.proximoContatoEm ?? null,
        observacoes: dados.observacoes ?? null,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: acompanhamento.id });
    const lido = criado && (await this.buscar(tx, contexto, criado.id));
    if (!lido) throw new Error('Acompanhamento criado não foi encontrado na mesma transação.');
    return lido;
  }

  async atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarAcompanhamentoValidado,
  ): Promise<AcompanhamentoDeReativacao | undefined> {
    await tx
      .update(acompanhamento)
      .set({ ...dados, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(acompanhamento.unidadeId, contexto.unidadeId), eq(acompanhamento.id, id)));
    return this.buscar(tx, contexto, id);
  }

  /** Grava o contato e aplica ao acompanhamento o que veio junto (etapa, próxima ação, próximo contato). */
  async registrarContato(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: RegistrarContatoDeReativacaoValidado & { ocorridoEm: string },
  ): Promise<InteracaoDeReativacao> {
    const [interacao] = await tx
      .insert(interacaoReativacao)
      .values({
        unidadeId: contexto.unidadeId,
        acompanhamentoId: id,
        ocorridoEm: dados.ocorridoEm,
        canal: dados.canal,
        resultado: dados.resultado ?? null,
        resposta: dados.resposta ?? null,
        etapaNova: dados.etapa ?? null,
        proximaAcao: dados.proximaAcao ?? null,
        proximoContatoEm: dados.proximoContatoEm ?? null,
        // Quem registrou vem do token de contexto (a pessoa logada), nunca do corpo.
        registradaPor: contexto.usuarioId,
        registradaPorNome: contexto.nome,
      })
      .returning();
    if (!interacao) throw new Error('Contato registrado não foi devolvido pelo banco.');

    await tx
      .update(acompanhamento)
      .set({
        // Contato registrado com data retroativa não "volta" o último contato.
        ultimoContatoEm: sql`greatest(${acompanhamento.ultimoContatoEm}, ${dados.ocorridoEm}::date)`,
        ...(dados.etapa !== undefined ? { etapa: dados.etapa } : {}),
        ...(dados.proximaAcao !== undefined ? { proximaAcao: dados.proximaAcao } : {}),
        ...(dados.proximoContatoEm !== undefined ? { proximoContatoEm: dados.proximoContatoEm } : {}),
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(acompanhamento.unidadeId, contexto.unidadeId), eq(acompanhamento.id, id)));

    return paraInteracao(interacao);
  }

  async interacoes(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<InteracaoDeReativacao[]> {
    const linhas = await tx
      .select()
      .from(interacaoReativacao)
      .where(and(eq(interacaoReativacao.unidadeId, contexto.unidadeId), eq(interacaoReativacao.acompanhamentoId, id)))
      .orderBy(desc(interacaoReativacao.ocorridoEm), desc(interacaoReativacao.id))
      .limit(200);
    return linhas.map(paraInteracao);
  }

  /** Fim sem reativação. Sem próxima ação nem retorno pendente: o acompanhamento vira histórico. */
  async encerrar(tx: Transacao, contexto: ContextoDaUnidade, id: string, motivo: string): Promise<void> {
    await tx
      .update(acompanhamento)
      .set({
        situacao: 'encerrada',
        encerradaEm: sql`now()`,
        motivoDoEncerramento: motivo,
        proximaAcao: null,
        proximoContatoEm: null,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(acompanhamento.unidadeId, contexto.unidadeId), eq(acompanhamento.id, id)));
  }

  /** Reativação confirmada pelo status oficial. O CHECK do banco exige a data e o status juntos. */
  async marcarReativada(tx: Transacao, contexto: ContextoDaUnidade, id: string, statusOficial: string): Promise<Date> {
    const [linha] = await tx
      .update(acompanhamento)
      .set({
        situacao: 'reativada',
        reativadaEm: sql`now()`,
        statusConfirmado: statusOficial,
        proximaAcao: null,
        proximoContatoEm: null,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(acompanhamento.unidadeId, contexto.unidadeId), eq(acompanhamento.id, id)))
      .returning({ reativadaEm: acompanhamento.reativadaEm });
    if (!linha?.reativadaEm) throw new Error('Reativação confirmada não foi devolvida pelo banco.');
    return linha.reativadaEm;
  }
}
