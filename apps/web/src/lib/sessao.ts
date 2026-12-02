/**
 * Sessão do usuário para as páginas protegidas (lida na API a cada requisição, nunca de cache).
 */
import 'server-only';
import { ehPapel, papelTemPermissao, type Papel, type Permissao } from '@central/contratos';
import { redirect } from 'next/navigation';
import { buscarNaApi, ErroDaApi } from './api-servidor';

interface SessaoDoBetterAuth {
  user: { id: string; name: string; email: string };
  session: { activeOrganizationId: string | null };
}

interface MembroAtivo {
  role: string;
  organizationId: string;
}

interface Unidade {
  id: string;
  name: string;
}

export interface SessaoDaCentral {
  usuario: { id: string; nome: string; email: string };
  unidade: { id: string; nome: string };
  /** Papel na unidade ativa (o primeiro reconhecido, se houver mais de um). */
  papel: Papel | null;
  papelGravado: string;
  pode: (permissao: Permissao) => boolean;
}

/** Exige login e unidade ativa; redireciona quando faltar algum dos dois. */
export async function exigirSessao(): Promise<SessaoDaCentral> {
  const sessao = await buscarNaApi<SessaoDoBetterAuth | null>('/api/auth/get-session');
  if (!sessao) redirect('/entrar');
  if (!sessao.session.activeOrganizationId) redirect('/selecionar-unidade');

  let membro: MembroAtivo;
  let unidades: Unidade[];
  try {
    [membro, unidades] = await Promise.all([
      buscarNaApi<MembroAtivo>('/api/auth/organization/get-active-member'),
      buscarNaApi<Unidade[]>('/api/auth/organization/list'),
    ]);
  } catch (erro) {
    // Unidade ativa da qual a pessoa não faz mais parte: escolher de novo.
    if (erro instanceof ErroDaApi && (erro.status === 400 || erro.status === 403)) redirect('/selecionar-unidade');
    throw erro;
  }

  const unidade = unidades.find((u) => u.id === sessao.session.activeOrganizationId);
  if (!unidade) redirect('/selecionar-unidade');
  const papel =
    membro.role
      .split(',')
      .map((p) => p.trim())
      .find(ehPapel) ?? null;

  return {
    usuario: { id: sessao.user.id, nome: sessao.user.name, email: sessao.user.email },
    unidade: { id: unidade.id, nome: unidade.name },
    papel,
    papelGravado: membro.role,
    pode: (permissao) => papelTemPermissao(membro.role, permissao),
  };
}
