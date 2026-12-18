/**
 * Verificações feitas na PARTIDA da API, antes de aceitar requisições, e na do comando de manutenção (ADR 0029).
 *
 * O isolamento por unidade depende de duas coisas que um erro de configuração pode quebrar sem
 * ninguém perceber: (1) a API conectar com um papel sujeito ao RLS e (2) toda tabela de negócio ter
 * RLS ligado. Se qualquer uma falhar, a API NÃO sobe e explica o motivo. Ver docs/dados/papeis-do-banco.md.
 * Também confere que o histórico de alterações continua somente acréscimo para o papel conectado.
 */
import type { Pool } from 'pg';

export class ConfiguracaoDoBancoInsegura extends Error {
  override readonly name = 'ConfiguracaoDoBancoInsegura';
}

interface LinhaDoPapel {
  usuario: string;
  superusuario: boolean;
  ignora_rls: boolean;
  tabelas_proprias: number;
}

/**
 * Quem conecta: a API (papel `<serviço>_app`) ou o comando de manutenção (`<serviço>_manutencao`, ADR 0029). Muda só o
 * que se aceita no histórico de alterações: a manutenção pode limpar o conteúdo copiado; a aplicação, nada.
 */
export type PapelConectado = 'aplicacao' | 'manutencao';

/**
 * Colunas do histórico que a manutenção pode alterar (ADR 0029 e ADR 0032): o conteúdo copiado, que ela apaga ao
 * anonimizar, e o nome de autor de uma conta removida. O GRANT só abre a coluna; o valor aceito é do gatilho abaixo.
 */
const COLUNAS_DO_HISTORICO_QUE_A_MANUTENCAO_LIMPA = ['usuario_nome', 'dados_anteriores', 'dados_novos'];

/**
 * Gatilho que limita a alteração do histórico ao valor limpo: `usuario_nome` só vira 'Conta removida', e
 * `dados_anteriores` e `dados_novos` só viram NULL; qualquer outra coluna, nunca. Sem ele, o GRANT por coluna deixaria
 * a manutenção gravar qualquer texto no histórico.
 */
export const GATILHO_DE_LIMPEZA_DO_HISTORICO = {
  gatilho: 'registro_auditoria_so_limpeza',
  funcao: 'limitar_alteracao_do_historico',
} as const;

export async function verificarSegurancaDoBanco(
  pool: Pool,
  papelConectado: PapelConectado = 'aplicacao',
): Promise<void> {
  const papel = await pool.query<LinhaDoPapel>(`
    select current_user as usuario,
           r.rolsuper as superusuario,
           r.rolbypassrls as ignora_rls,
           (select count(*)::int from pg_tables t
             where t.schemaname = 'public' and t.tableowner = current_user) as tabelas_proprias
      from pg_roles r
     where r.rolname = current_user`);
  const linha = papel.rows[0];
  if (!linha) throw new ConfiguracaoDoBancoInsegura('Não foi possível identificar o papel conectado ao banco.');

  if (linha.superusuario || linha.ignora_rls) {
    throw new ConfiguracaoDoBancoInsegura(
      `O papel "${linha.usuario}" é superusuário ou ignora RLS. O serviço deve conectar com o papel de aplicação dele (ex.: equipe_app). Ver docs/dados/papeis-do-banco.md.`,
    );
  }
  if (linha.tabelas_proprias > 0) {
    throw new ConfiguracaoDoBancoInsegura(
      `O papel "${linha.usuario}" é dono de tabelas. O serviço deve conectar com o papel de aplicação, não com o de migração. Ver docs/dados/papeis-do-banco.md.`,
    );
  }

  // Toda tabela com coluna unidade_id é tabela de negócio e PRECISA de RLS ligado e forçado.
  const semRls = await pool.query<{ tabela: string }>(`
    select c.relname as tabela
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind = 'r'
       and exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'unidade_id' and not a.attisdropped)
       and not (c.relrowsecurity and c.relforcerowsecurity)
     order by 1`);
  if (semRls.rows.length > 0) {
    const tabelas = semRls.rows.map((r) => r.tabela).join(', ');
    throw new ConfiguracaoDoBancoInsegura(
      `Tabelas com unidade_id sem RLS ligado e forçado: ${tabelas}. Veja docs/guias/criar-servico.md (passo do RLS).`,
    );
  }

  await verificarHistoricoSomenteAcrescimo(pool, papelConectado);
}

/**
 * O histórico de alterações é somente acréscimo (ADR 0029): nenhum papel do serviço apaga linhas dele, e só a
 * manutenção altera alguma coluna: o conteúdo copiado e o nome de autor de conta removida, e só com o gatilho de
 * limpeza ligado. Um GRANT a mais numa migração, ou o gatilho desligado, derruba a partida aqui.
 */
async function verificarHistoricoSomenteAcrescimo(pool: Pool, papelConectado: PapelConectado): Promise<void> {
  const historico = await pool.query<{ apaga: boolean; colunas_alteraveis: string[]; gatilho_de_limpeza: boolean }>(
    `
    select has_table_privilege(current_user, t.oid, 'DELETE') or has_table_privilege(current_user, t.oid, 'TRUNCATE')
             as apaga,
           array(select a.attname::text from pg_attribute a
                  where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
                    and has_column_privilege(current_user, t.oid, a.attnum, 'UPDATE')
                  order by a.attnum) as colunas_alteraveis,
           exists (select 1 from pg_trigger g
                     join pg_proc p on p.oid = g.tgfoid
                     join pg_namespace n on n.oid = p.pronamespace
                    where g.tgrelid = t.oid and not g.tgisinternal
                      and g.tgname = $1 and p.proname = $2 and n.nspname = 'public'
                      and g.tgenabled in ('O', 'A')
                      -- BEFORE UPDATE, por linha (bits de pg_trigger.tgtype: 1 = linha, 2 = before, 16 = update)
                      and g.tgtype & 19 = 19) as gatilho_de_limpeza
      from (select to_regclass('public.registro_auditoria') as oid) t
     where t.oid is not null`,
    [GATILHO_DE_LIMPEZA_DO_HISTORICO.gatilho, GATILHO_DE_LIMPEZA_DO_HISTORICO.funcao],
  );
  const linha = historico.rows[0];
  if (!linha) return; // serviço sem histórico de alterações (ex.: identidade)

  const permitidas = papelConectado === 'manutencao' ? COLUNAS_DO_HISTORICO_QUE_A_MANUTENCAO_LIMPA : [];
  const proibidas = linha.colunas_alteraveis.filter((coluna) => !permitidas.includes(coluna));
  if (linha.apaga || proibidas.length > 0) {
    const detalhe = linha.apaga ? 'pode apagar linhas' : `pode alterar ${proibidas.join(', ')}`;
    throw new ConfiguracaoDoBancoInsegura(
      `O histórico de alterações (registro_auditoria) é somente acréscimo, mas o papel conectado ${detalhe}. Ver docs/dados/papeis-do-banco.md.`,
    );
  }
  if (linha.colunas_alteraveis.length > 0 && !linha.gatilho_de_limpeza) {
    throw new ConfiguracaoDoBancoInsegura(
      `O papel conectado pode alterar o histórico de alterações (registro_auditoria), mas o gatilho ${GATILHO_DE_LIMPEZA_DO_HISTORICO.gatilho} não existe ou está desligado: sem ele, qualquer texto entraria no histórico. Ver docs/dados/papeis-do-banco.md.`,
    );
  }
}
