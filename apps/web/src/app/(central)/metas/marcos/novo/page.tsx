import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../componentes/ui.module.css';
import { exigirSessao } from '../../../../../lib/sessao';
import { FormularioMarco } from '../../FormularioMarco';

export const metadata: Metadata = { title: 'Novo marco' };

/** Novo marco de carreira. A lista começa vazia: nenhuma proposta do PDF vira regra sem confirmação. */
export default async function PaginaNovoMarco() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ meta: ['editar'] })) notFound();

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Novo marco</h1>
          <p className={ui.subtitulo}>
            <Link href="/metas">Metas</Link> / novo marco
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioMarco />
      </div>
    </>
  );
}
