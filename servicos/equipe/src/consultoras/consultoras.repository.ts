/**
 * Acesso a dados de consultoras. As operações recebem a transação (`tx`) aberta pelo serviço com
 * `naUnidade(...)` (RLS ativo): assim a alteração e o evento dela entram NA MESMA transação.
 * O filtro explícito por unidade_id também está presente: são duas camadas independentes, e o filtro
 * explícito ajuda o PostgreSQL a usar o índice (unidade_id, ...).
 */
import { Injectable } from '@nestjs/common';
import type {
  Alteracao,
  AtualizarConsultoraValidada,
  Consultora,
  CriarConsultoraValidada,
  COLUNAS_ORDENAVEIS_DE_CONSULTORAS,
  Pagina,
  ResumoConsultoras,
  SentidoDeOrdenacao,
} from '@central/contratos';
import { Banco, ordenarPela, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { registroAuditoria } from '../auditoria/auditoria.schema.js';
import { consultora } from './consultoras.schema.js';

export interface FiltrosDeConsultoras {
  pagina: number;
  tamanhoPagina: number;
  busca?: string | undefined;
  /** Códigos oficiais; `A_CONFIRMAR` traz quem não tem status. Vários = qualquer um deles (ex.: as ativas). */
  status?: string[] | undefined;
  situacao: 'ativas' | 'arquivadas' | 'todas';
  ids?: string[] | undefined;
  /** Coluna do cabeçalho; sem ela, vale a ordem de sempre (nome). */
  ordenarPor?: ColunaOrdenavelDeConsultoras | undefined;
  sentido: SentidoDeOrdenacao;
}

type ColunaOrdenavelDeConsultoras = (typeof COLUNAS_ORDENAVEIS_DE_CONSULTORAS)[number];

/** O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. */
const ordenaveis = {
  nome: consultora.nome,
  codigoMk: consultora.codigoMk,
  statusOficial: consultora.statusOficial,
} satisfies Record<ColunaOrdenavelDeConsultoras, SQLWrapper>;

/** Escapa curingas do LIKE (% e _) para que a busca seja literal. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

const iniciadora = alias(consultora, 'iniciadora');

const colunas = {
  id: consultora.id,
  nome: consultora.nome,
  codigoMk: consultora.codigoMk,
  telefone: consultora.telefone,
  email: consultora.email,
  dataInicio: consultora.dataInicio,
  iniciadoraId: iniciadora.id,
  iniciadoraNome: iniciadora.nome,
  statusOficial: consultora.statusOficial,
  observacoes: consultora.observacoes,
  arquivadaEm: consultora.arquivadaEm,
  criadoEm: consultora.criadoEm,
  atualizadoEm: consultora.atualizadoEm,
};

type Linha = { [K in keyof typeof colunas]: (typeof colunas)[K]['_']['data'] | null };

function paraConsultora(linha: Linha): Consultora {
  return {
    id: linha.id as string,
    nome: linha.nome as string,
    codigoMk: linha.codigoMk,
    telefone: linha.telefone,
    email: linha.email,
    dataInicio: linha.dataInicio,
    iniciadora:
      linha.iniciadoraId && linha.iniciadoraNome ? { id: linha.iniciadoraId, nome: linha.iniciadoraNome } : null,
    statusOficial: linha.statusOficial,
    observacoes: linha.observacoes,
    arquivadaEm: linha.arquivadaEm?.toISOString() ?? null,
    criadoEm: (linha.criadoEm as Date).toISOString(),
    atualizadoEm: (linha.atualizadoEm as Date).toISOString(),
  };
}

/** Converte chaves snake_case do histórico (to_jsonb da linha) para camelCase, sem campos internos. */
const CAMPOS_INTERNOS = new Set(['unidade_id', 'atualizado_em', 'atualizado_por', 'criado_por', 'criado_em']);
function limparDadosDoHistorico(dados: unknown): Record<string, unknown> | null {
  if (typeof dados !== 'object' || dados === null) return null;
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(dados)) {
    if (CAMPOS_INTERNOS.has(chave)) continue;
    saida[chave.replace(/_([a-z])/g, (_, letra: string) => letra.toUpperCase())] = valor;
  }
  return saida;
}

@Injectable()
export class ConsultorasRepository {
  constructor(private readonly banco: Banco) {}

  /** Abre a transação com o contexto da unidade (RLS + auditoria). */
  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Consultora | undefined> {
    return tx
      .select(colunas)
      .from(consultora)
      .leftJoin(iniciadora, eq(iniciadora.id, consultora.iniciadoraId))
      .where(and(eq(consultora.unidadeId, contexto.unidadeId), eq(consultora.id, id)))
      .limit(1)
      .then(([linha]) => (linha ? paraConsultora(linha) : undefined));
  }

  async listar(tx: Transacao, contexto: ContextoDaUnidade, filtros: FiltrosDeConsultoras): Promise<Pagina<Consultora>> {
    const condicoes: SQL[] = [eq(consultora.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativas') condicoes.push(isNull(consultora.arquivadaEm));
    if (filtros.situacao === 'arquivadas') condicoes.push(isNotNull(consultora.arquivadaEm));
    if (filtros.status) {
      const codigos = filtros.status.filter((status) => status !== 'A_CONFIRMAR');
      const porStatus = or(
        filtros.status.includes('A_CONFIRMAR') ? isNull(consultora.statusOficial) : undefined,
        codigos.length > 0 ? inArray(consultora.statusOficial, codigos) : undefined,
      );
      if (porStatus) condicoes.push(porStatus);
    }
    if (filtros.ids) condicoes.push(inArray(consultora.id, filtros.ids));
    if (filtros.busca) {
      const padrao = `%${escaparLike(filtros.busca)}%`;
      const busca = or(ilike(consultora.nome, padrao), ilike(consultora.codigoMk, padrao));
      if (busca) condicoes.push(busca);
    }
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(consultora).where(filtro);
    // A coluna pedida vem primeiro; a ordem de sempre desempata, e o id deixa a paginação estável.
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];
    const linhas = await tx
      .select(colunas)
      .from(consultora)
      .leftJoin(iniciadora, eq(iniciadora.id, consultora.iniciadoraId))
      .where(filtro)
      .orderBy(...pedida, asc(consultora.nome), asc(consultora.id))
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: linhas.map(paraConsultora),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  async inserir(tx: Transacao, contexto: ContextoDaUnidade, dados: CriarConsultoraValidada): Promise<Consultora> {
    const [criada] = await tx
      .insert(consultora)
      .values({
        ...dados,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: consultora.id });
    const consultoraCriada = criada && (await this.buscar(tx, contexto, criada.id));
    if (!consultoraCriada) throw new Error('Consultora criada não foi encontrada na mesma transação.');
    return consultoraCriada;
  }

  async atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarConsultoraValidada | { arquivadaEm: Date | null },
  ): Promise<Consultora | undefined> {
    const [atualizada] = await tx
      .update(consultora)
      .set({ ...dados, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(consultora.unidadeId, contexto.unidadeId), eq(consultora.id, id)))
      .returning({ id: consultora.id });
    return atualizada ? this.buscar(tx, contexto, atualizada.id) : undefined;
  }

  async resumo(tx: Transacao, contexto: ContextoDaUnidade): Promise<ResumoConsultoras> {
    const porStatus = await tx
      .select({ status: consultora.statusOficial, quantidade: count() })
      .from(consultora)
      .where(and(eq(consultora.unidadeId, contexto.unidadeId), isNull(consultora.arquivadaEm)))
      .groupBy(consultora.statusOficial)
      .orderBy(asc(consultora.statusOficial));
    const [arquivadas] = await tx
      .select({ quantidade: count() })
      .from(consultora)
      .where(and(eq(consultora.unidadeId, contexto.unidadeId), isNotNull(consultora.arquivadaEm)));
    return {
      total: porStatus.reduce((soma, linha) => soma + linha.quantidade, 0),
      arquivadas: arquivadas?.quantidade ?? 0,
      porStatus,
    };
  }

  async historico(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Alteracao[]> {
    const linhas = await tx
      .select({
        id: registroAuditoria.id,
        operacao: registroAuditoria.operacao,
        usuarioId: registroAuditoria.usuarioId,
        usuarioNome: registroAuditoria.usuarioNome,
        dadosAnteriores: registroAuditoria.dadosAnteriores,
        dadosNovos: registroAuditoria.dadosNovos,
        ocorridoEm: registroAuditoria.ocorridoEm,
      })
      .from(registroAuditoria)
      .where(
        and(
          eq(registroAuditoria.unidadeId, contexto.unidadeId),
          eq(registroAuditoria.tabela, 'consultora'),
          eq(registroAuditoria.registroId, id),
        ),
      )
      .orderBy(desc(registroAuditoria.ocorridoEm), desc(registroAuditoria.id))
      .limit(200);

    return linhas.map((linha) => {
      const anteriores = limparDadosDoHistorico(linha.dadosAnteriores);
      const novos = limparDadosDoHistorico(linha.dadosNovos);
      const chaves = new Set([...Object.keys(anteriores ?? {}), ...Object.keys(novos ?? {})]);
      const camposAlterados = [...chaves].filter(
        (chave) => JSON.stringify(anteriores?.[chave]) !== JSON.stringify(novos?.[chave]),
      );
      return {
        id: linha.id,
        operacao: linha.operacao as Alteracao['operacao'],
        usuario: linha.usuarioId && linha.usuarioNome ? { id: linha.usuarioId, nome: linha.usuarioNome } : null,
        camposAlterados,
        dadosAnteriores: anteriores,
        dadosNovos: novos,
        ocorridoEm: linha.ocorridoEm.toISOString(),
      };
    });
  }
}
