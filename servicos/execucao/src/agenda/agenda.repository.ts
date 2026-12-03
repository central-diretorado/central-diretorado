/**
 * Acesso a dados da agenda. Mesmo padrão das tarefas: as operações recebem a transação aberta com
 * `naUnidade(...)` (RLS ativo) e filtram por unidade_id também na consulta. As consultas de uma operação vão
 * uma depois da outra: a transação tem uma conexão só (docs/guias/criar-servico.md).
 */
import { Injectable } from '@nestjs/common';
import type {
  AtualizarCompromissoValidado,
  Compromisso,
  CriarCompromissoValidado,
  EstadoDoCompromisso,
  ListarCompromissosQueryValidada,
  Pagina,
  TipoDeCompromisso,
  TipoDeVinculo,
} from '@central/contratos';
import { Banco, type ContextoDaUnidade, type Transacao } from '@central/nucleo/banco';
import { and, asc, count, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import { compromisso } from './agenda.schema.js';

const colunas = {
  id: compromisso.id,
  titulo: compromisso.titulo,
  tipo: compromisso.tipo,
  estado: compromisso.estado,
  data: compromisso.data,
  horaInicio: compromisso.horaInicio,
  horaFim: compromisso.horaFim,
  local: compromisso.local,
  descricao: compromisso.descricao,
  responsavelId: compromisso.responsavelId,
  vinculoTipo: compromisso.vinculoTipo,
  vinculoId: compromisso.vinculoId,
  criadoEm: compromisso.criadoEm,
  atualizadoEm: compromisso.atualizadoEm,
};

interface Linha {
  id: string;
  titulo: string;
  tipo: string;
  estado: string;
  data: string;
  horaInicio: string | null;
  horaFim: string | null;
  local: string | null;
  descricao: string | null;
  responsavelId: string | null;
  vinculoTipo: string | null;
  vinculoId: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

/** O banco devolve "HH:MM:SS"; o contrato usa "HH:MM" (a coluna não guarda segundos). */
const horaDoContrato = (hora: string | null) => (hora === null ? null : hora.slice(0, 5));

function paraCompromisso(linha: Linha): Compromisso {
  return {
    id: linha.id,
    titulo: linha.titulo,
    tipo: linha.tipo as TipoDeCompromisso,
    estado: linha.estado as EstadoDoCompromisso,
    data: linha.data,
    horaInicio: horaDoContrato(linha.horaInicio),
    horaFim: horaDoContrato(linha.horaFim),
    local: linha.local,
    descricao: linha.descricao,
    responsavelId: linha.responsavelId,
    vinculo:
      linha.vinculoTipo && linha.vinculoId ? { tipo: linha.vinculoTipo as TipoDeVinculo, id: linha.vinculoId } : null,
    criadoEm: linha.criadoEm.toISOString(),
    atualizadoEm: linha.atualizadoEm.toISOString(),
  };
}

/** Vínculo do contrato ({ tipo, id } | null | undefined) para as duas colunas da tabela. */
function colunasDoVinculo(vinculo: CriarCompromissoValidado['vinculo']) {
  if (vinculo === undefined) return {};
  return { vinculoTipo: vinculo?.tipo ?? null, vinculoId: vinculo?.id ?? null };
}

/**
 * Ordem da agenda. Crescente: dia, os sem horário primeiro (valem para o dia todo), depois o horário. A
 * decrescente é o espelho, para ler o histórico do mais recente para trás.
 */
const ORDENS = {
  crescente: [
    asc(compromisso.data),
    sql`${compromisso.horaInicio} asc nulls first`,
    sql`${compromisso.horaFim} asc nulls first`,
  ],
  decrescente: [
    desc(compromisso.data),
    sql`${compromisso.horaInicio} desc nulls last`,
    sql`${compromisso.horaFim} desc nulls last`,
  ],
} as const;

@Injectable()
export class AgendaRepository {
  constructor(private readonly banco: Banco) {}

  naUnidade<T>(contexto: ContextoDaUnidade, trabalho: (tx: Transacao) => Promise<T>): Promise<T> {
    return this.banco.naUnidade(contexto, trabalho);
  }

  async buscar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Compromisso | undefined> {
    const [linha] = await tx
      .select(colunas)
      .from(compromisso)
      .where(and(eq(compromisso.unidadeId, contexto.unidadeId), eq(compromisso.id, id)))
      .limit(1);
    return linha ? paraCompromisso(linha) : undefined;
  }

  /** Lê o estado e BLOQUEIA a linha até o fim da transação: alterações simultâneas acontecem uma por vez. */
  async bloquear(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<EstadoDoCompromisso | undefined> {
    const [linha] = await tx
      .select({ estado: compromisso.estado })
      .from(compromisso)
      .where(and(eq(compromisso.unidadeId, contexto.unidadeId), eq(compromisso.id, id)))
      .for('update');
    return linha?.estado as EstadoDoCompromisso | undefined;
  }

  async listar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    filtros: ListarCompromissosQueryValidada,
  ): Promise<Pagina<Compromisso>> {
    const condicoes: (SQL | undefined)[] = [eq(compromisso.unidadeId, contexto.unidadeId)];
    if (filtros.estado !== 'todos') condicoes.push(eq(compromisso.estado, filtros.estado));
    if (filtros.de) condicoes.push(gte(compromisso.data, filtros.de));
    if (filtros.ate) condicoes.push(lte(compromisso.data, filtros.ate));
    if (filtros.tipo) condicoes.push(eq(compromisso.tipo, filtros.tipo));
    if (filtros.responsavel) {
      // "eu" é a pessoa do token, nunca um valor que o cliente escolhe.
      condicoes.push(
        eq(compromisso.responsavelId, filtros.responsavel === 'eu' ? contexto.usuarioId : filtros.responsavel),
      );
    }
    if (filtros.vinculoTipo && filtros.vinculoId) {
      condicoes.push(eq(compromisso.vinculoTipo, filtros.vinculoTipo), eq(compromisso.vinculoId, filtros.vinculoId));
    }
    const filtro = and(...condicoes);
    const [totalizacao] = await tx.select({ total: count() }).from(compromisso).where(filtro);
    const linhas = await tx
      .select(colunas)
      .from(compromisso)
      .where(filtro)
      .orderBy(...ORDENS[filtros.ordem], asc(compromisso.titulo), asc(compromisso.id))
      .limit(filtros.tamanhoPagina)
      .offset((filtros.pagina - 1) * filtros.tamanhoPagina);
    return {
      itens: linhas.map(paraCompromisso),
      total: totalizacao?.total ?? 0,
      pagina: filtros.pagina,
      tamanhoPagina: filtros.tamanhoPagina,
    };
  }

  async inserir(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    dados: CriarCompromissoValidado & { responsavelId: string | null },
  ): Promise<Compromisso> {
    const { vinculo, ...resto } = dados;
    const [criado] = await tx
      .insert(compromisso)
      .values({
        ...resto,
        ...colunasDoVinculo(vinculo),
        // unidade e autoria SEMPRE do contexto autenticado, nunca do corpo da requisição.
        unidadeId: contexto.unidadeId,
        criadoPor: contexto.usuarioId,
        atualizadoPor: contexto.usuarioId,
      })
      .returning({ id: compromisso.id });
    const compromissoCriado = criado && (await this.buscar(tx, contexto, criado.id));
    if (!compromissoCriado) throw new Error('Compromisso criado não foi encontrado na mesma transação.');
    return compromissoCriado;
  }

  /** Edição pelos campos do contrato (o vínculo vira as duas colunas da tabela). */
  atualizar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    dados: AtualizarCompromissoValidado,
  ): Promise<Compromisso | undefined> {
    const { vinculo, ...resto } = dados;
    return this.gravar(tx, contexto, id, { ...resto, ...colunasDoVinculo(vinculo) });
  }

  /** Reativação: o compromisso cancelado volta para a agenda (o histórico de alterações guarda o cancelamento). */
  reativar(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<Compromisso | undefined> {
    return this.gravar(tx, contexto, id, { estado: 'agendado' });
  }

  private async gravar(
    tx: Transacao,
    contexto: ContextoDaUnidade,
    id: string,
    valores: Partial<typeof compromisso.$inferInsert>,
  ): Promise<Compromisso | undefined> {
    const [atualizado] = await tx
      .update(compromisso)
      .set({ ...valores, atualizadoEm: sql`now()`, atualizadoPor: contexto.usuarioId })
      .where(and(eq(compromisso.unidadeId, contexto.unidadeId), eq(compromisso.id, id)))
      .returning({ id: compromisso.id });
    return atualizado ? this.buscar(tx, contexto, atualizado.id) : undefined;
  }
}
