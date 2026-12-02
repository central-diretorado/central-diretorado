import type { Consultora, Pagina } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioPotencial } from '../FormularioPotencial';

export const metadata: Metadata = { title: 'Novo potencial' };

export default async function PaginaNovoPotencial() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ potencial: ['criar'] })) notFound();
  const ativas = sessao.pode({ consultora: ['ler'] })
    ? await buscarNaApi<Pagina<Consultora>>('/api/consultoras?situacao=ativas&tamanhoPagina=100')
    : null;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Novo potencial</h1>
          <p className={ui.subtitulo}>
            <Link href="/potenciais">Potenciais</Link> / novo
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioPotencial opcoesDeIniciadora={(ativas?.itens ?? []).map(({ id, nome }) => ({ id, nome }))} />
      </div>
    </>
  );
}
