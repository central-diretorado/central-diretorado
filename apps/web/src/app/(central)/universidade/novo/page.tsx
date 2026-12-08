import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioCurso } from '../FormularioCurso';

export const metadata: Metadata = { title: 'Novo curso' };

/** Novo curso no catálogo da unidade ("permitir novos", PDF). Os 7 oficiais entram pelo botão do catálogo. */
export default async function PaginaNovoCurso() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ curso: ['criar'] })) notFound();

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Novo curso</h1>
          <p className={ui.subtitulo}>
            <Link href="/universidade">Universidade MK</Link> / novo
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioCurso />
      </div>
    </>
  );
}
