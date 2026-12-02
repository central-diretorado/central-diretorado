/**
 * Verificações feitas na PARTIDA da API, antes de aceitar requisições.
 *
 * O isolamento por unidade depende de duas coisas que um erro de configuração pode quebrar sem
 * ninguém perceber: (1) a API conectar com um papel sujeito ao RLS e (2) toda tabela de negócio ter
 * RLS ligado. Se qualquer uma falhar, a API NÃO sobe e explica o motivo. Ver docs/dados/papeis-do-banco.md.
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

export async function verificarSegurancaDoBanco(pool: Pool): Promise<void> {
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
}
