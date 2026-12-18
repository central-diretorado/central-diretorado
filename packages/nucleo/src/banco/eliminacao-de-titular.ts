/**
 * Eliminação a pedido da titular, na manutenção de cada serviço (ADR 0032, passo 3 da eliminação; PR 5b).
 *
 * Para cada pendência da unidade (`anonimizacao_pendente`, anotada pelo consumidor de `titular.eliminacao_pedida`),
 * numa só transação, com o papel `<serviço>_manutencao` e sob o RLS:
 * 1. as regras do serviço anonimizam ou apagam os registros da pessoa e trocam o nome de autor da conta removida;
 * 2. o histórico de alterações desses registros perde o conteúdo copiado (inclusive a linha que a própria
 *    anonimização acabou de gravar), e o autor da conta removida vira "Conta removida", com o ID mantido. O gatilho
 *    do histórico só aceita esses valores;
 * 3. as mensagens mortas da caixa de saída que citam algum dos IDs são apagadas;
 * 4. o registro de exclusões vai para o armazenamento só de acréscimo ANTES do commit, numa chave fixa
 *    (`<protocolo>-<serviço>`): se a transação cair depois, a próxima rodada regrava na mesma chave e o armazenamento
 *    reconhece a repetição;
 * 5. `titular.eliminacao_concluida` entra na caixa de saída, e a pendência é apagada.
 *
 * O evento sai pelo relay do próprio serviço no ar, com o usuário dele no RabbitMQ: a manutenção não tem credencial
 * de mensageria. Só IDs e contagens saem do serviço.
 */
import { randomUUID } from 'node:crypto';
import {
  type CargaDeEvento,
  type DadosDeEliminacaoConcluida,
  EVENTOS_DE_TITULAR,
  type PessoaNoRegistro,
  type Servico,
} from '@central/contratos';
import type { PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { and, asc, eq, type SQL, sql } from 'drizzle-orm';
import type { RegistroImutavel } from '../registro-imutavel/registro-imutavel.js';
import { anonimizacaoPendente } from './anonimizacao-pendente.js';
import type { Transacao } from './banco.js';
import type { TarefaDeManutencao } from './manutencao.js';

/** Nome de autor de uma conta removida, no histórico e nos `*_por_nome` (ADR 0032). O gatilho do histórico só aceita este. */
export const AUTOR_DE_CONTA_REMOVIDA = 'Conta removida';

/** Quanto tempo o registro de exclusões fica: o da rotação dos backups (ADR 0029). */
export const RETENCAO_DO_REGISTRO_DE_EXCLUSOES_DIAS = 30;

export const VERSAO_DO_EVENTO_DE_ELIMINACAO_CONCLUIDA = 1;

export interface PendenciaDeEliminacao {
  readonly pedidoId: string;
  readonly protocolo: string;
  readonly motivo: 'eliminacao' | 'oposicao';
  readonly unidadeId: string;
  readonly recebidaEm: Date;
  readonly pessoa: PessoaNoRegistro;
}

/** Um registro tocado pela eliminação. `tabela` é o nome no banco, como em `registro_auditoria.tabela`. */
export interface RegistroEliminado {
  readonly tabela: string;
  readonly id: string;
}

export interface ResultadoDasRegras {
  readonly anonimizados: readonly RegistroEliminado[];
  readonly apagados: readonly RegistroEliminado[];
}

/** O que cada serviço sabe das próprias tabelas: o resto da eliminação é igual nos três. */
export interface RegrasDeEliminacao {
  /**
   * Anonimiza ou apaga os registros da pessoa na unidade (filtrando por `unidade_id` também na consulta) e troca o nome
   * de autor da conta removida nas tabelas do serviço. Não mexe no histórico: a tarefa limpa depois.
   */
  eliminar(tx: Transacao, pendencia: PendenciaDeEliminacao): Promise<ResultadoDasRegras>;
}

export interface OpcoesDaEliminacao {
  readonly servico: Servico;
  readonly regras: RegrasDeEliminacao;
  readonly registro: RegistroImutavel;
  /** A caixa de saída do serviço (o mesmo schema `nest_outbox` que o relay dele lê). */
  readonly caixaDeSaida: Pick<PostgresOutboxStore, 'add'>;
  /** Para os testes. Padrão: agora. */
  readonly agora?: () => Date;
}

const ROTULO = (registro: RegistroEliminado) => `${registro.tabela}:${registro.id}`;

export function tarefaDeEliminacaoDeTitular(opcoes: OpcoesDaEliminacao): TarefaDeManutencao {
  return {
    nome: 'eliminacao-de-titular',
    async executar(tx, unidadeId) {
      const pendencias = await tx
        .select()
        .from(anonimizacaoPendente)
        .where(eq(anonimizacaoPendente.unidadeId, unidadeId))
        .orderBy(asc(anonimizacaoPendente.recebidaEm));
      let registros = 0;
      for (const linha of pendencias) {
        const pendencia: PendenciaDeEliminacao = {
          pedidoId: linha.pedidoId,
          protocolo: linha.protocolo,
          motivo: linha.motivo as PendenciaDeEliminacao['motivo'],
          unidadeId,
          recebidaEm: linha.recebidaEm,
          pessoa: {
            consultoraId: linha.consultoraId,
            potencialId: linha.potencialId,
            clienteId: linha.clienteId,
            contaId: linha.contaId,
          },
        };
        const resultado = await opcoes.regras.eliminar(tx, pendencia);
        const tocados = [...resultado.anonimizados, ...resultado.apagados];
        await limparHistorico(tx, unidadeId, tocados, pendencia.pessoa.contaId);
        await apagarMensagensMortas(tx, idsCitados(pendencia.pessoa, tocados));
        await gravarRegistroDeExclusoes(opcoes, pendencia, resultado);
        await publicarConclusao(opcoes, tx, pendencia, resultado);
        await tx
          .delete(anonimizacaoPendente)
          .where(and(eq(anonimizacaoPendente.unidadeId, unidadeId), eq(anonimizacaoPendente.id, linha.id)));
        registros += tocados.length;
      }
      return registros;
    },
  };
}

/**
 * O histórico dos registros tocados perde o conteúdo copiado, e o autor da conta removida vira "Conta removida". O
 * gatilho `registro_auditoria_so_limpeza` recusa qualquer outro valor.
 *
 * O conteúdo copiado de OUTROS registros (a venda que a conta registrou, por exemplo) fica, mas o nome dela sai de
 * dentro dele: cada chave `*_por_nome` cujo `*_por` é a conta vira "Conta removida". Só onde algo muda: no serviço
 * sem essas colunas no histórico, nenhuma linha é alterada.
 */
// Lista em `sql.param`: dentro do template, o Drizzle expande um array em tupla ($1, $2), que não vira text[].
async function limparHistorico(
  tx: Transacao,
  unidadeId: string,
  tocados: readonly RegistroEliminado[],
  contaId: string | null,
): Promise<void> {
  if (tocados.length > 0) {
    await tx.execute(sql`
      update registro_auditoria set dados_anteriores = null, dados_novos = null
       where unidade_id = ${unidadeId}
         and tabela || ':' || registro_id::text = any(${sql.param(tocados.map(ROTULO))}::text[])
         and (dados_anteriores is not null or dados_novos is not null)`);
  }
  if (contaId) {
    await tx.execute(sql`
      update registro_auditoria set usuario_nome = ${AUTOR_DE_CONTA_REMOVIDA}
       where unidade_id = ${unidadeId} and usuario_id = ${contaId}
         and usuario_nome is distinct from ${AUTOR_DE_CONTA_REMOVIDA}`);
    const anteriores = semNomeDaConta(sql.raw('dados_anteriores'), contaId);
    const novos = semNomeDaConta(sql.raw('dados_novos'), contaId);
    await tx.execute(sql`
      with trocado as (
        select id, ${anteriores} as anteriores, ${novos} as novos, dados_anteriores, dados_novos
          from registro_auditoria
         where unidade_id = ${unidadeId}
           and (dados_anteriores::text like ${`%${contaId}%`} or dados_novos::text like ${`%${contaId}%`})
      )
      update registro_auditoria r set dados_anteriores = t.anteriores, dados_novos = t.novos
        from trocado t
       where r.id = t.id and r.unidade_id = ${unidadeId}
         and (t.anteriores is distinct from t.dados_anteriores or t.novos is distinct from t.dados_novos)`);
  }
}

/**
 * A cópia de uma linha no histórico (`dados_anteriores` ou `dados_novos`) com cada `<x>_por_nome` trocado por
 * "Conta removida" quando `<x>_por` é a conta. As outras chaves ficam iguais: é o que o gatilho da execução aceita.
 */
function semNomeDaConta(coluna: SQL, contaId: string): SQL {
  return sql`case when ${coluna} is null then null else coalesce((
      select jsonb_object_agg(e.key, case
               when e.key like '%\\_por\\_nome' and ${coluna} ->> left(e.key, -5) = ${contaId}
               then to_jsonb(${AUTOR_DE_CONTA_REMOVIDA}::text)
               else e.value end)
        from jsonb_each(${coluna}) as e), '{}'::jsonb) end`;
}

function idsCitados(pessoa: PessoaNoRegistro, tocados: readonly RegistroEliminado[]): string[] {
  const ids = [pessoa.consultoraId, pessoa.potencialId, pessoa.clienteId, pessoa.contaId, ...tocados.map((r) => r.id)];
  return [...new Set(ids.filter((id): id is string => id !== null))];
}

/**
 * Mensagens mortas da caixa de saída (eventos que o serviço não conseguiu publicar) que citam os IDs: o evento de
 * consultora, por exemplo, leva o nome. A tabela não tem unidade (é da biblioteca), mas os IDs são UUIDs: o filtro
 * por eles não alcança outra pessoa.
 */
async function apagarMensagensMortas(tx: Transacao, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const padroes = ids.map((id) => `%${id}%`);
  await tx.execute(sql`
    delete from nest_outbox.dead_letters
     where coalesce(key, '') like any(${sql.param(padroes)}::text[])
        or coalesce(payload::text, '') like any(${sql.param(padroes)}::text[])`);
}

async function gravarRegistroDeExclusoes(
  opcoes: OpcoesDaEliminacao,
  pendencia: PendenciaDeEliminacao,
  resultado: ResultadoDasRegras,
): Promise<void> {
  const agora = (opcoes.agora ?? (() => new Date()))();
  const retencaoAte = new Date(agora.getTime() + RETENCAO_DO_REGISTRO_DE_EXCLUSOES_DIAS * 24 * 60 * 60 * 1000);
  // Só IDs, protocolo, tipo e datas (ADR 0029): com eles, a restauração de um backup refaz a eliminação.
  await opcoes.registro.gravarUmaVez(
    'exclusoes',
    {
      servico: opcoes.servico,
      protocolo: pendencia.protocolo,
      pedidoId: pendencia.pedidoId,
      motivo: pendencia.motivo,
      unidadeId: pendencia.unidadeId,
      consultoraId: pendencia.pessoa.consultoraId,
      potencialId: pendencia.pessoa.potencialId,
      clienteId: pendencia.pessoa.clienteId,
      contaId: pendencia.pessoa.contaId,
      eliminadoEm: agora.toISOString(),
      anonimizados: resultado.anonimizados.map(ROTULO),
      apagados: resultado.apagados.map(ROTULO),
    },
    { retencaoAte, momento: pendencia.recebidaEm, identificador: `${pendencia.protocolo}-${opcoes.servico}` },
  );
}

async function publicarConclusao(
  opcoes: OpcoesDaEliminacao,
  tx: Transacao,
  pendencia: PendenciaDeEliminacao,
  resultado: ResultadoDasRegras,
): Promise<void> {
  const agora = Date.now();
  const carga: CargaDeEvento<DadosDeEliminacaoConcluida> = {
    versao: VERSAO_DO_EVENTO_DE_ELIMINACAO_CONCLUIDA,
    unidadeId: pendencia.unidadeId,
    dados: {
      pedidoId: pendencia.pedidoId,
      anonimizados: resultado.anonimizados.length,
      apagados: resultado.apagados.length,
    },
  };
  // A chave de ordenação é o pedido. O id do envelope sai daqui: o consumidor descarta repetições por ele.
  await opcoes.caixaDeSaida.add(tx, [
    {
      id: randomUUID(),
      topic: EVENTOS_DE_TITULAR.eliminacaoConcluida,
      payload: carga,
      headers: {},
      key: pendencia.pedidoId,
      createdAt: agora,
      availableAt: agora,
      attempts: 0,
      lastError: null,
    },
  ]);
}
