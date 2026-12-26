/**
 * Acesso a dados das clientes. Mesmo padrão da agenda: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta. As consultas de uma operação vão uma
 * depois da outra: a transação tem uma conexão só (docs/guias/criar-servico.md).
 */
import { Injectable } from '@nestjs/common';
import type {
  AtualizarClienteValidado,
  CanalDaCliente,
  Cliente,
  COLUNAS_ORDENAVEIS_DE_CLIENTES,
  ConsentimentoDeOfertas,
  CriarClienteValidado,
  ListarClientesQueryValidada,
  NecessidadeDaPele,
  Pagina,
  ProdutoDeInteresse,
  RegistrarConsentimentoDeOfertasValidado,
  TipoDePele,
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
  like,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { cliente, configuracaoDeClientes, consentimentoDeOfertas } from './clientes.schema.js';

/** Escapa curingas do LIKE (% e _) para que a busca seja literal. */
function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
}

const colunasDaCliente = {
  id: cliente.id,
  nome: cliente.nome,
  telefone: cliente.telefone,
  email: cliente.email,
  tipoDePele: cliente.tipoDePele,
  necessidades: cliente.necessidades,
  interesses: cliente.interesses,
  canalPreferido: cliente.canalPreferido,
  maioridadeConfirmadaEm: cliente.maioridadeConfirmadaEm,
  maioridadeConfirmadaPor: cliente.maioridadeConfirmadaPor,
  arquivadaEm: cliente.arquivadaEm,
  criadoEm: cliente.criadoEm,
  atualizadoEm: cliente.atualizadoEm,
};

const colunasDoConsentimento = {
  id: consentimentoDeOfertas.id,
  clienteId: consentimentoDeOfertas.clienteId,
  consente: consentimentoDeOfertas.consente,
  data: consentimentoDeOfertas.data,
  canal: consentimentoDeOfertas.canal,
  texto: consentimentoDeOfertas.texto,
  registradoEm: consentimentoDeOfertas.registradoEm,
  registradoPor: consentimentoDeOfertas.registradoPor,
  registradoPorNome: consentimentoDeOfertas.registradoPorNome,
};

interface LinhaDaCliente {
  id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  tipoDePele: string | null;
  necessidades: string[];
  interesses: string[];
  canalPreferido: string | null;
  maioridadeConfirmadaEm: Date;
  maioridadeConfirmadaPor: string;
  arquivadaEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

interface LinhaDoConsentimento {
  id: string;
  clienteId: string;
  consente: boolean;
  data: string;
  canal: string;
  texto: string | null;
  registradoEm: Date;
  registradoPor: string;
  registradoPorNome: string;
}

function paraConsentimento(linha: LinhaDoConsentimento): ConsentimentoDeOfertas {
  return {
    id: linha.id,
    consente: linha.consente,
    data: linha.data,
    canal: linha.canal as CanalDaCliente,
    texto: linha.texto,
    registradoEm: linha.registradoEm.toISOString(),
    registradoPor: linha.registradoPor,
    registradoPorNome: linha.registradoPorNome,
  };
}

function paraCliente(linha: LinhaDaCliente, consentimento: LinhaDoConsentimento | undefined): Cliente {
  return {
    id: linha.id,
    nome: linha.nome,
    telefone: linha.telefone,
    email: linha.email,
    tipoDePele: linha.tipoDePele as TipoDePele | null,
    necessidades: linha.necessidades as NecessidadeDaPele[],
    interesses: linha.interesses as ProdutoDeInteresse[],
    canalPreferido: linha.canalPreferido as CanalDaCliente | null,
    maioridadeConfirmadaEm: linha.maioridadeConfirmadaEm.toISOString(),
    maioridadeConfirmadaPor: linha.maioridadeConfirmadaPor,
    consentimentoDeOfertas: consentimento ? paraConsentimento(consentimento) : null,
    arquivadaEm: linha.arquivadaEm?.toISOString() ?? null,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

/** Do mais recente para o mais antigo. O ID (uuidv7) desempata registros com o mesmo instante. */
const MAIS_RECENTE_PRIMEIRO = [desc(consentimentoDeOfertas.registradoEm), desc(consentimentoDeOfertas.id)] as const;

export interface ConfiguracaoLida {
  nomeDaConsultora: string;
  atualizadoEm: Date;
}

/** O que cada coluna do cabeçalho ordena. A chave vem da lista fechada do contrato, nunca do texto da URL. */
const ordenaveis = { nome: cliente.nome } satisfies Record<(typeof COLUNAS_ORDENAVEIS_DE_CLIENTES)[number], SQLWrapper>;

@Injectable()
export class ClientesRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Cliente | undefined> {
    const [linha] = await tx
      .select(colunasDaCliente)
      .from(cliente)
      .where(and(eq(cliente.unidadeId, contexto.unidadeId), eq(cliente.id, id)))
      .limit(1);
    if (!linha) return undefined;
    const ultimo = await this.ultimoConsentimento(tx, contexto, id);
    return paraCliente(linha, ultimo);
  }

  async existe(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<boolean> {
    const [linha] = await tx
      .select({ id: cliente.id })
      .from(cliente)
      .where(and(eq(cliente.unidadeId, contexto.unidadeId), eq(cliente.id, id)))
      .limit(1);
    return Boolean(linha);
  }

  /**
   * Lê se a cliente está arquivada e BLOQUEIA a linha até o fim da transação: alterações e registros de
   * consentimento simultâneos acontecem um por vez.
   */
  async bloquear(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
  ): Promise<{ arquivadaEm: Date | null } | undefined> {
    const [linha] = await tx
      .select({ arquivadaEm: cliente.arquivadaEm })
      .from(cliente)
      .where(and(eq(cliente.unidadeId, contexto.unidadeId), eq(cliente.id, id)))
      .for('update');
    return linha;
  }

  async listar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarClientesQueryValidada,
  ): Promise<Pagina<Cliente>> {
    const condicoes: (SQL | undefined)[] = [eq(cliente.unidadeId, contexto.unidadeId)];
    if (filtros.situacao === 'ativas') condicoes.push(isNull(cliente.arquivadaEm));
    if (filtros.situacao === 'arquivadas') condicoes.push(isNotNull(cliente.arquivadaEm));
    if (filtros.ids) condicoes.push(inArray(cliente.id, filtros.ids));
    if (filtros.busca) {
      const padrao = `%${escaparLike(filtros.busca)}%`;
      const opcoes = [ilike(cliente.nome, padrao), ilike(cliente.email, padrao)];
      // O telefone fica só com dígitos: "(11) 9888" acha "119888...". Dígitos não têm curinga do LIKE.
      const digitos = filtros.busca.replace(/\D/g, '');
      if (digitos.length >= 2) opcoes.push(like(cliente.telefone, `%${digitos}%`));
      condicoes.push(or(...opcoes));
    }
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(cliente).where(filtro);
    // A coluna pedida vem primeiro; a ordem de sempre desempata, e o id deixa a paginação estável.
    const pedida = filtros.ordenarPor ? [ordenarPela(ordenaveis[filtros.ordenarPor], filtros.sentido)] : [];
    const linhas = await tx
      .select(colunasDaCliente)
      .from(cliente)
      .where(filtro)
      .orderBy(...pedida, asc(cliente.nome), asc(cliente.id))
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    const ultimos = await this.ultimosConsentimentos(
      tx,
      contexto,
      linhas.map((linha) => linha.id),
    );
    return {
      itens: linhas.map((linha) => paraCliente(linha, ultimos.get(linha.id))),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  async inserir(tx: Transacao, contexto: ContextoDaUnidade, dados: CriarClienteValidado): Promise<Cliente> {
    // A confirmação vira "quando e quem" pelo servidor; o booleano do corpo não é guardado.
    const { maioridadeConfirmada: _confirmada, ...ficha } = dados;
    const [criada] = await tx
      .insert(cliente)
      .values({
        ...ficha,
        maioridadeConfirmadaEm: sql`now()`,
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        maioridadeConfirmadaPor: contexto.usuarioId,
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: cliente.id });
    const clienteCriada = criada && (await this.buscar(tx, contexto, criada.id));
    if (!clienteCriada) throw new Error('Cliente criada não foi encontrada na mesma transação.');
    return clienteCriada;
  }

  atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarClienteValidado,
  ): Promise<Cliente | undefined> {
    return this.gravar(tx, contexto, id, dados);
  }

  definirArquivamento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    arquivar: boolean,
  ): Promise<Cliente | undefined> {
    return this.gravar(tx, contexto, id, { arquivadaEm: arquivar ? new Date() : null });
  }

  async ultimoConsentimento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    clienteId: string,
  ): Promise<LinhaDoConsentimento | undefined> {
    const [linha] = await tx
      .select(colunasDoConsentimento)
      .from(consentimentoDeOfertas)
      .where(
        and(eq(consentimentoDeOfertas.unidadeId, contexto.unidadeId), eq(consentimentoDeOfertas.clienteId, clienteId)),
      )
      .orderBy(...MAIS_RECENTE_PRIMEIRO)
      .limit(1);
    return linha;
  }

  /** Histórico completo do consentimento de uma cliente, do mais recente para o mais antigo. */
  async consentimentos(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    clienteId: string,
  ): Promise<ConsentimentoDeOfertas[]> {
    const linhas = await tx
      .select(colunasDoConsentimento)
      .from(consentimentoDeOfertas)
      .where(
        and(eq(consentimentoDeOfertas.unidadeId, contexto.unidadeId), eq(consentimentoDeOfertas.clienteId, clienteId)),
      )
      .orderBy(...MAIS_RECENTE_PRIMEIRO);
    return linhas.map(paraConsentimento);
  }

  /** Quem registrou vem do token (ID e nome): a prova não depende da conta continuar existindo. */
  async registrarConsentimento(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    clienteId: string,
    dados: RegistrarConsentimentoDeOfertasValidado,
    texto: string | null,
  ): Promise<void> {
    await tx.insert(consentimentoDeOfertas).values({
      unidadeId: contexto.unidadeId,
      clienteId,
      consente: dados.consente,
      data: dados.data,
      canal: dados.canal,
      texto,
      registradoPor: contexto.usuarioId,
      registradoPorNome: contexto.nome,
    });
  }

  async lerConfiguracao(tx: Transacao, contexto: ContextoDaUnidade): Promise<ConfiguracaoLida | undefined> {
    const [linha] = await tx
      .select({
        nomeDaConsultora: configuracaoDeClientes.nomeDaConsultora,
        atualizadoEm: configuracaoDeClientes.atualizadoEm,
      })
      .from(configuracaoDeClientes)
      .where(eq(configuracaoDeClientes.unidadeId, contexto.unidadeId))
      .limit(1);
    return linha;
  }

  async salvarConfiguracao(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    nomeDaConsultora: string,
  ): Promise<ConfiguracaoLida> {
    const [linha] = await tx
      .insert(configuracaoDeClientes)
      .values({ unidadeId: contexto.unidadeId, nomeDaConsultora, atualizadoPor: contexto.usuarioId })
      .onConflictDoUpdate({
        target: configuracaoDeClientes.unidadeId,
        set: { nomeDaConsultora, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId },
      })
      .returning({
        nomeDaConsultora: configuracaoDeClientes.nomeDaConsultora,
        atualizadoEm: configuracaoDeClientes.atualizadoEm,
      });
    if (!linha) throw new Error('A configuração de clientes não foi gravada.');
    return linha;
  }

  /** Último registro de cada cliente da lista, numa consulta só. */
  private async ultimosConsentimentos(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    ids: string[],
  ): Promise<Map<string, LinhaDoConsentimento>> {
    if (ids.length === 0) return new Map();
    const linhas = await tx
      .selectDistinctOn([consentimentoDeOfertas.clienteId], colunasDoConsentimento)
      .from(consentimentoDeOfertas)
      .where(
        and(eq(consentimentoDeOfertas.unidadeId, contexto.unidadeId), inArray(consentimentoDeOfertas.clienteId, ids)),
      )
      .orderBy(consentimentoDeOfertas.clienteId, ...MAIS_RECENTE_PRIMEIRO);
    return new Map(linhas.map((linha) => [linha.clienteId, linha]));
  }

  private async gravar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: Partial<typeof cliente.$inferInsert>,
  ): Promise<Cliente | undefined> {
    const [atualizada] = await tx
      .update(cliente)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(cliente.unidadeId, contexto.unidadeId), eq(cliente.id, id)))
      .returning({ id: cliente.id });
    return atualizada ? this.buscar(tx, contexto, atualizada.id) : undefined;
  }
}
