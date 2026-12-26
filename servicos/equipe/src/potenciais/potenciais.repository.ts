/**
 * Acesso a dados do funil de potenciais. Mesmo padrão das consultoras: as operações recebem a transação
 * aberta com `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta.
 *
 * "Hoje" e "mês" são calculados no PRÓPRIO banco, no fuso da unidade (FUSO_HORARIO_DA_UNIDADE): a lista,
 * o filtro de atrasados e o resumo usam a mesma referência, sem depender do relógio de cada servidor.
 */
import { Injectable } from '@nestjs/common';
import {
  ETAPAS_DO_POTENCIAL,
  ETAPAS_EM_ANDAMENTO,
  FUSO_HORARIO_DA_UNIDADE,
  type COLUNAS_ORDENAVEIS_DE_POTENCIAIS,
  type AtualizarPotencialValidado,
  type CriarPotencialValidado,
  type EtapaDoPotencial,
  type Interacao,
  type ListarPotenciaisQueryValidada,
  type Pagina,
  type Potencial,
  type RegistrarContatoValidado,
  type ResumoPotenciais,
} from '@central/contratos';
import { Banco, ordenarPela, posicaoNaLista, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { consultora } from '../consultoras/consultoras.schema.js';
import { escaparLike } from '../consultoras/consultoras.repository.js';
import { interacaoPotencial, potencial } from './potenciais.schema.js';

/** Hoje (date) no fuso da unidade. O fuso vai como parâmetro, nunca concatenado. */
const HOJE = sql`(now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text)::date`;
/** Início do mês corrente no fuso da unidade, como instante (timestamptz). */
const INICIO_DO_MES = sql`(date_trunc('month', now() at time zone ${FUSO_HORARIO_DA_UNIDADE}::text) at time zone ${FUSO_HORARIO_DA_UNIDADE}::text)`;

const emAndamento = inArray(potencial.etapa, [...ETAPAS_EM_ANDAMENTO]);
const atrasado = and(emAndamento, lt(potencial.proximoContatoEm, HOJE));

const iniciadora = alias(consultora, 'iniciadora');
const consultoraVinculada = alias(consultora, 'consultora_vinculada');

const colunas = {
  id: potencial.id,
  nome: potencial.nome,
  telefone: potencial.telefone,
  email: potencial.email,
  etapa: potencial.etapa,
  proximaAcao: potencial.proximaAcao,
  proximoContatoEm: potencial.proximoContatoEm,
  ultimoContatoEm: potencial.ultimoContatoEm,
  retornoAtrasado: sql<boolean>`coalesce(${atrasado}, false)`,
  iniciadoraId: iniciadora.id,
  iniciadoraNome: iniciadora.nome,
  consultoraId: consultoraVinculada.id,
  consultoraNome: consultoraVinculada.nome,
  convertidoEm: potencial.convertidoEm,
  observacoes: potencial.observacoes,
  maioridadeConfirmadaEm: potencial.maioridadeConfirmadaEm,
  maioridadeConfirmadaPor: potencial.maioridadeConfirmadaPor,
  criadoEm: potencial.criadoEm,
  atualizadoEm: potencial.atualizadoEm,
};

interface Linha {
  id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  etapa: string;
  proximaAcao: string | null;
  proximoContatoEm: string | null;
  ultimoContatoEm: string | null;
  retornoAtrasado: boolean;
  iniciadoraId: string | null;
  iniciadoraNome: string | null;
  consultoraId: string | null;
  consultoraNome: string | null;
  convertidoEm: Date | null;
  observacoes: string | null;
  maioridadeConfirmadaEm: Date | null;
  maioridadeConfirmadaPor: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

const referencia = (id: string | null, nome: string | null) => (id && nome ? { id, nome } : null);

function paraPotencial(linha: Linha): Potencial {
  return {
    id: linha.id,
    nome: linha.nome,
    telefone: linha.telefone,
    email: linha.email,
    etapa: linha.etapa as EtapaDoPotencial,
    proximaAcao: linha.proximaAcao,
    proximoContatoEm: linha.proximoContatoEm,
    ultimoContatoEm: linha.ultimoContatoEm,
    retornoAtrasado: linha.retornoAtrasado,
    iniciadora: referencia(linha.iniciadoraId, linha.iniciadoraNome),
    consultora: referencia(linha.consultoraId, linha.consultoraNome),
    convertidoEm: linha.convertidoEm?.toISOString() ?? null,
    observacoes: linha.observacoes,
    maioridadeConfirmadaEm: linha.maioridadeConfirmadaEm?.toISOString() ?? null,
    maioridadeConfirmadaPor: linha.maioridadeConfirmadaPor,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

/** O que a conversão precisa saber do potencial, lido com a linha bloqueada (FOR UPDATE). */
export interface PotencialParaAlterar {
  id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  etapa: EtapaDoPotencial;
  iniciadoraId: string | null;
}

/**
 * O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. A etapa
 * segue a ordem do funil, não a do alfabeto.
 */
const ordenaveis = {
  nome: potencial.nome,
  etapa: posicaoNaLista(potencial.etapa, ETAPAS_DO_POTENCIAL),
  proximoContatoEm: potencial.proximoContatoEm,
} satisfies Record<(typeof COLUNAS_ORDENAVEIS_DE_POTENCIAIS)[number], SQLWrapper>;

@Injectable()
export class PotenciaisRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  private consulta(tx: Transacao) {
    return tx
      .select(colunas)
      .from(potencial)
      .leftJoin(iniciadora, eq(iniciadora.id, potencial.iniciadoraId))
      .leftJoin(consultoraVinculada, eq(consultoraVinculada.id, potencial.consultoraId));
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Potencial | undefined> {
    const [linha] = await this.consulta(tx)
      .where(and(eq(potencial.unidadeId, contexto.unidadeId), eq(potencial.id, id)))
      .limit(1);
    return linha ? paraPotencial(linha) : undefined;
  }

  /**
   * Lê e BLOQUEIA a linha até o fim da transação. Duas conversões (ou um contato e uma conversão)
   * simultâneas do mesmo potencial passam a acontecer uma depois da outra, e a segunda vê o resultado
   * da primeira: não há como converter duas vezes.
   */
  async bloquear(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<PotencialParaAlterar | undefined> {
    const [linha] = await tx
      .select({
        id: potencial.id,
        nome: potencial.nome,
        telefone: potencial.telefone,
        email: potencial.email,
        etapa: potencial.etapa,
        iniciadoraId: potencial.iniciadoraId,
      })
      .from(potencial)
      .where(and(eq(potencial.unidadeId, contexto.unidadeId), eq(potencial.id, id)))
      .for('update');
    return linha ? { ...linha, etapa: linha.etapa as EtapaDoPotencial } : undefined;
  }

  async listar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarPotenciaisQueryValidada,
  ): Promise<Pagina<Potencial>> {
    const condicoes: (SQL | undefined)[] = [eq(potencial.unidadeId, contexto.unidadeId)];
    if (filtros.etapa === 'em_andamento') condicoes.push(emAndamento);
    else if (filtros.etapa !== 'todas') condicoes.push(eq(potencial.etapa, filtros.etapa));
    if (filtros.atrasados) condicoes.push(atrasado);
    if (filtros.ids) condicoes.push(inArray(potencial.id, filtros.ids));
    if (filtros.busca) {
      const padrao = `%${escaparLike(filtros.busca)}%`;
      condicoes.push(
        or(ilike(potencial.nome, padrao), ilike(potencial.email, padrao), ilike(potencial.telefone, padrao)),
      );
    }
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(potencial).where(filtro);
    // A coluna pedida vem primeiro. A ordem de sempre desempata: próximo contato mais antigo primeiro (os
    // atrasados no topo), sem data no fim; o id deixa a paginação estável.
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];
    const linhas = await this.consulta(tx)
      .where(filtro)
      .orderBy(...pedida, sql`${potencial.proximoContatoEm} asc nulls last`, asc(potencial.nome), asc(potencial.id))
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: linhas.map(paraPotencial),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  async inserir(tx: Transacao, contexto: ContextoDaUnidade, dados: CriarPotencialValidado): Promise<Potencial> {
    // O contrato só deixa chegar aqui com a maioridade confirmada (literal true). O que se grava é quando e quem
    // confirmou, nunca uma data de nascimento.
    const { maioridadeConfirmada: _confirmada, ...campos } = dados;
    const [criado] = await tx
      .insert(potencial)
      .values({
        ...campos,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        maioridadeConfirmadaEm: sql`now()`,
        maioridadeConfirmadaPor: contexto.usuarioId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: potencial.id });
    const potencialCriado = criado && (await this.buscar(tx, contexto, criado.id));
    if (!potencialCriado) throw new Error('Potencial criado não foi encontrado na mesma transação.');
    return potencialCriado;
  }

  async atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarPotencialValidado,
  ): Promise<Potencial | undefined> {
    const [atualizado] = await tx
      .update(potencial)
      .set({ ...dados, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(potencial.unidadeId, contexto.unidadeId), eq(potencial.id, id)))
      .returning({ id: potencial.id });
    return atualizado ? this.buscar(tx, contexto, atualizado.id) : undefined;
  }

  /** Grava o contato e aplica ao potencial o que veio junto (etapa, próxima ação, próximo contato). */
  async registrarContato(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: RegistrarContatoValidado & { ocorridoEm: string },
  ): Promise<Interacao> {
    const [interacao] = await tx
      .insert(interacaoPotencial)
      .values({
        unidadeId: contexto.unidadeId,
        potencialId: id,
        ocorridoEm: dados.ocorridoEm,
        canal: dados.canal,
        resposta: dados.resposta ?? null,
        interesse: dados.interesse ?? null,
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
      .update(potencial)
      .set({
        // Contato registrado com data retroativa não "volta" o último contato.
        ultimoContatoEm: sql`greatest(${potencial.ultimoContatoEm}, ${dados.ocorridoEm}::date)`,
        ...(dados.etapa !== undefined ? { etapa: dados.etapa } : {}),
        ...(dados.proximaAcao !== undefined ? { proximaAcao: dados.proximaAcao } : {}),
        ...(dados.proximoContatoEm !== undefined ? { proximoContatoEm: dados.proximoContatoEm } : {}),
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(potencial.unidadeId, contexto.unidadeId), eq(potencial.id, id)));

    return paraInteracao(interacao);
  }

  async interacoes(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Interacao[]> {
    const linhas = await tx
      .select()
      .from(interacaoPotencial)
      .where(and(eq(interacaoPotencial.unidadeId, contexto.unidadeId), eq(interacaoPotencial.potencialId, id)))
      .orderBy(desc(interacaoPotencial.ocorridoEm), desc(interacaoPotencial.id))
      .limit(200);
    return linhas.map(paraInteracao);
  }

  /** Marca o início confirmado. O CHECK do banco exige etapa, consultora e data juntas. */
  async marcarConvertido(tx: Transacao, contexto: ContextoDaUnidade, id: string, consultoraId: string): Promise<void> {
    await tx
      .update(potencial)
      .set({
        etapa: 'inicio',
        consultoraId,
        convertidoEm: sql`now()`,
        // Início confirmado encerra o funil: sem próxima ação nem retorno pendente.
        proximaAcao: null,
        proximoContatoEm: null,
        atualizadoEm: sql`now()`,
        atualizadoPor: contexto.usuarioId,
      })
      .where(and(eq(potencial.unidadeId, contexto.unidadeId), eq(potencial.id, id)));
  }

  /**
   * Indicadores do funil. As consultas vão uma depois da outra, nunca com Promise.all: a transação tem uma
   * conexão só, e o driver pg não aceita consultas simultâneas na mesma conexão (avisa no 8 e recusa no 9).
   */
  async resumo(tx: Transacao, contexto: ContextoDaUnidade): Promise<ResumoPotenciais> {
    const daUnidade = eq(potencial.unidadeId, contexto.unidadeId);
    const porEtapa = await tx
      .select({ etapa: potencial.etapa, quantidade: count() })
      .from(potencial)
      .where(daUnidade)
      .groupBy(potencial.etapa)
      .orderBy(asc(potencial.etapa));
    const [contatos] = await tx
      .select({ quantidade: count() })
      .from(interacaoPotencial)
      .where(and(eq(interacaoPotencial.unidadeId, contexto.unidadeId), eq(interacaoPotencial.ocorridoEm, HOJE)));
    const [inicios] = await tx
      .select({ quantidade: count() })
      .from(potencial)
      .where(and(daUnidade, gte(potencial.convertidoEm, INICIO_DO_MES)));
    const [atrasados] = await tx.select({ quantidade: count() }).from(potencial).where(and(daUnidade, atrasado));
    const etapas = porEtapa.map((linha) => ({ etapa: linha.etapa as EtapaDoPotencial, quantidade: linha.quantidade }));
    return {
      contatosHoje: contatos?.quantidade ?? 0,
      iniciosNoMes: inicios?.quantidade ?? 0,
      retornosAtrasados: atrasados?.quantidade ?? 0,
      emAndamento: etapas
        .filter((linha) => (ETAPAS_EM_ANDAMENTO as readonly string[]).includes(linha.etapa))
        .reduce((soma, linha) => soma + linha.quantidade, 0),
      porEtapa: etapas,
    };
  }
}

function paraInteracao(linha: typeof interacaoPotencial.$inferSelect): Interacao {
  return {
    id: linha.id,
    ocorridoEm: linha.ocorridoEm,
    canal: linha.canal as Interacao['canal'],
    resposta: linha.resposta,
    interesse: linha.interesse as Interacao['interesse'],
    etapaNova: linha.etapaNova as Interacao['etapaNova'],
    proximaAcao: linha.proximaAcao,
    proximoContatoEm: linha.proximoContatoEm,
    registradaPor: referencia(linha.registradaPor, linha.registradaPorNome),
    criadoEm: linha.criadoEm.toISOString(),
  };
}
