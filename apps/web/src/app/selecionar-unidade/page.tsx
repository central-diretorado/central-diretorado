import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TelaDeAcesso } from '../../componentes/TelaDeAcesso';
import { buscarNaApi } from '../../lib/api-servidor';
import { EscolherUnidade } from './EscolherUnidade';

export const metadata: Metadata = { title: 'Escolher unidade' };

export default async function PaginaSelecionarUnidade() {
  const sessao = await buscarNaApi<{ user: { name: string } } | null>('/api/auth/get-session');
  if (!sessao) redirect('/entrar');
  const unidades = await buscarNaApi<{ id: string; name: string }[]>('/api/auth/organization/list');
  return (
    <TelaDeAcesso>
      <h2>Escolha a unidade</h2>
      <p>Olá, {sessao.user.name}. Em qual unidade você quer trabalhar agora?</p>
      <EscolherUnidade unidades={unidades.map((u) => ({ id: u.id, nome: u.name }))} />
    </TelaDeAcesso>
  );
}
