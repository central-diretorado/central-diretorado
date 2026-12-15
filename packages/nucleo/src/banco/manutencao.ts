/**
 * Rotina de manutenção de um serviço: o comando `dist/manutencao/reter.js` (ADR 0029 e ADR 0032).
 *
 * Roda com o papel `<serviço>_manutencao` (`BANCO_URL_MANUTENCAO`), que NÃO ignora o RLS:
 * 1. confere a segurança do banco, como a API na partida (sem superusuário, sem BYPASSRLS, sem ser dono de tabela,
 *    RLS forçado em toda tabela com unidade_id, histórico somente acréscimo);
 * 2. pega a lista das unidades com dados na função `manutencao.unidades_com_dados()` do próprio banco. Ela roda com o
 *    dono dela, `<serviço>_lista_unidades` (sem login, com BYPASSRLS, só com SELECT na coluna unidade_id), e devolve
 *    só IDs. A lista vem de cada serviço, e não da identidade (ADR 0032, atualização de 15/12/2026);
 * 3. para cada unidade, abre uma transação com o mesmo contexto da aplicação (`naUnidade`) e roda as tarefas sob o
 *    RLS. Uma falha numa unidade desfaz só a transação dela, vai para o log e não impede as outras.
 *
 * As tarefas (anonimização a pedido da titular e por prazo) entram nos PRs seguintes do ADR 0032.
 */
import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { descreverErroParaLog } from '../erros/filtro-de-erros.js';
import { Banco, type BancoDrizzle, type ContextoDaUnidade, type Transacao } from './banco.js';
import { criarDrizzle, criarPool } from './pool.js';
import { verificarSegurancaDoBanco } from './verificacao-de-seguranca.js';

/** Uma etapa da manutenção. Roda dentro da transação de uma unidade, sob o RLS. */
export interface TarefaDeManutencao {
  /** Nome fixo, para o log. */
  readonly nome: string;
  /** Devolve quantos registros alterou ou apagou nesta unidade. */
  executar(tx: Transacao, unidadeId: string): Promise<number>;
}

export interface OpcoesDaManutencao {
  /** Conexão com o papel `<serviço>_manutencao`. */
  url: string;
  /** Aparece em pg_stat_activity (ex.: equipe-manutencao). */
  nomeDaAplicacao: string;
  /** Todas as tabelas do serviço (o objeto exportado pelo esquema.ts dele). */
  esquema: Record<string, unknown>;
  tarefas: readonly TarefaDeManutencao[];
}

export interface ResumoDaManutencao {
  unidades: number;
  unidadesComFalha: number;
  /** Registros alterados ou apagados, por tarefa. */
  registrosPorTarefa: Record<string, number>;
}

/** Quem aparece no histórico de alterações quando a manutenção muda um registro (sem usuário: é uma rotina). */
export const AUTOR_DA_MANUTENCAO = { nome: 'Rotina de manutenção', papel: 'manutencao' } as const;

/** IDs das unidades com dados neste serviço, pela função do banco (o papel de manutenção não os vê sem unidade). */
export async function listarUnidadesComDados(banco: BancoDrizzle): Promise<string[]> {
  const resultado = await banco.execute<{ unidade_id: string }>(
    sql`select unidade_id from manutencao.unidades_com_dados() as lista (unidade_id) order by unidade_id`,
  );
  return resultado.rows.map((linha) => linha.unidade_id);
}

export async function rodarManutencao(opcoes: OpcoesDaManutencao): Promise<ResumoDaManutencao> {
  const logger = new Logger('Manutencao');
  const pool = criarPool({ url: opcoes.url, maximo: 1, nomeDaAplicacao: opcoes.nomeDaAplicacao });
  try {
    await verificarSegurancaDoBanco(pool, 'manutencao');
    const drizzle = criarDrizzle(pool, opcoes.esquema);
    const banco = new Banco(drizzle);
    const unidades = await listarUnidadesComDados(drizzle);

    const registrosPorTarefa: Record<string, number> = Object.fromEntries(opcoes.tarefas.map((t) => [t.nome, 0]));
    let unidadesComFalha = 0;
    for (const unidadeId of unidades) {
      const contexto: ContextoDaUnidade = { unidadeId, usuarioId: '', ...AUTOR_DA_MANUTENCAO };
      try {
        const contagens = await banco.naUnidade(contexto, async (tx) => {
          const porTarefa: [string, number][] = [];
          for (const tarefa of opcoes.tarefas) porTarefa.push([tarefa.nome, await tarefa.executar(tx, unidadeId)]);
          return porTarefa;
        });
        for (const [nome, quantidade] of contagens)
          registrosPorTarefa[nome] = (registrosPorTarefa[nome] ?? 0) + quantidade;
      } catch (erro) {
        unidadesComFalha += 1;
        logger.error('Falha na manutenção de uma unidade', { unidadeId, erro: descreverErroParaLog(erro) });
      }
    }

    const resumo = { unidades: unidades.length, unidadesComFalha, registrosPorTarefa };
    logger.log('Manutenção concluída', resumo);
    return resumo;
  } finally {
    await pool.end();
  }
}

/**
 * Ponto de entrada de linha de comando compartilhado pelos serviços (cada um passa o esquema e as tarefas dele).
 * Lê BANCO_URL_MANUTENCAO. Termina com código 1 se a configuração for insegura ou se alguma unidade falhar, para a
 * plataforma que agenda o comando avisar.
 */
export async function rodarManutencaoPelaLinhaDeComando(opcoes: Omit<OpcoesDaManutencao, 'url'>): Promise<void> {
  const url = process.env['BANCO_URL_MANUTENCAO'];
  if (!url) {
    console.error(
      'Defina BANCO_URL_MANUTENCAO (conexão com o papel de manutenção do serviço). Ver docs/guias/configuracao.md.',
    );
    process.exit(1);
  }
  try {
    const resumo = await rodarManutencao({ ...opcoes, url });
    if (resumo.unidadesComFalha > 0) process.exit(1);
  } catch (erro) {
    // Descrição segura: do erro do banco, só o código. A mensagem do Drizzle traz o SQL e os parâmetros, e o erro
    // completo pode trazer a URL de conexão com senha. Sem a pilha, que repete a mensagem.
    const descricao = descreverErroParaLog(erro);
    delete descricao['pilha'];
    console.error('Falha na manutenção:', descricao);
    process.exit(1);
  }
}
