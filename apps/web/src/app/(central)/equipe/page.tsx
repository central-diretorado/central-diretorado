import { ehPapel, ROTULOS_DOS_PAPEIS } from '@central/contratos';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { exigirSessao } from '../../../lib/sessao';
import { AcoesDoConvite, AcoesDoMembro, FormularioConvite } from './AcoesDaEquipe';

export const metadata: Metadata = { title: 'Equipe e acessos' };

interface Membro {
  id: string;
  role: string;
  user: { id: string; name: string; email: string };
}

interface Convite {
  id: string;
  email: string;
  role: string | null;
  status: string;
  expiresAt: string;
}

const formatoDeData = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function rotuloDoPapel(papel: string | null): string {
  return (papel ?? '')
    .split(',')
    .map((parte) => parte.trim())
    .map((parte) => (ehPapel(parte) ? ROTULOS_DOS_PAPEIS[parte] : parte))
    .join(', ');
}

/** Quem tem acesso à unidade e convites pendentes. Regras de quem pode convidar/remover: API (Better Auth + papéis). */
export default async function PaginaEquipe() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ equipe: ['ler'] })) notFound();

  const unidade = encodeURIComponent(sessao.unidade.id);
  const [{ members: membros }, convites] = await Promise.all([
    buscarNaApi<{ members: Membro[] }>(`/api/auth/organization/list-members?organizationId=${unidade}&limit=200`),
    buscarNaApi<Convite[]>(`/api/auth/organization/list-invitations?organizationId=${unidade}`),
  ]);
  const pendentes = convites.filter((c) => c.status === 'pending' && new Date(c.expiresAt) > new Date());
  const podeConvidar = sessao.pode({ invitation: ['create'] });
  const podeRemover = sessao.pode({ member: ['delete'] });

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Equipe e acessos</h1>
          <p className={ui.subtitulo}>Quem acessa a unidade {sessao.unidade.nome} e com qual papel.</p>
        </div>
      </div>

      {podeConvidar ? (
        <section className={ui.cartao} aria-labelledby="titulo-convidar">
          <h2 className={ui.secaoTitulo} id="titulo-convidar">
            Convidar pessoa
          </h2>
          <FormularioConvite unidadeId={sessao.unidade.id} podeConvidarDiretora={sessao.papel === 'diretora'} />
        </section>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-membros">
        <h2 className={ui.secaoTitulo} id="titulo-membros">
          Pessoas com acesso
        </h2>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col" className={ui.colunaOpcional}>
                  E-mail
                </th>
                <th scope="col">Papel</th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {membros.map((membro) => (
                <tr key={membro.id}>
                  <td className={ui.textoLivre}>{membro.user.name}</td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{membro.user.email}</td>
                  <td>{rotuloDoPapel(membro.role)}</td>
                  <td>
                    {podeRemover && membro.user.id !== sessao.usuario.id && !membro.role.includes('diretora') ? (
                      <AcoesDoMembro membroId={membro.id} unidadeId={sessao.unidade.id} nome={membro.user.name} />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={ui.cartao} aria-labelledby="titulo-convites">
        <h2 className={ui.secaoTitulo} id="titulo-convites">
          Convites pendentes
        </h2>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">E-mail</th>
                <th scope="col">Papel</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Vale até
                </th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pendentes.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={4}>
                    Nenhum convite pendente.
                  </td>
                </tr>
              ) : (
                pendentes.map((convite) => (
                  <tr key={convite.id}>
                    <td className={ui.textoLivre}>{convite.email}</td>
                    <td>{rotuloDoPapel(convite.role)}</td>
                    <td className={ui.colunaOpcional}>{formatoDeData.format(new Date(convite.expiresAt))}</td>
                    <td>
                      <AcoesDoConvite conviteId={convite.id} podeCancelar={sessao.pode({ invitation: ['cancel'] })} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
