import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioTrilha } from '../FormularioTrilha';

export const metadata: Metadata = { title: 'Nova trilha' };

/** Nova trilha padrão. Ela nasce vazia: as etapas são cadastradas na página da trilha. */
export default async function PaginaNovaTrilha() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['criar'] })) notFound();

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Nova trilha</h1>
          <p className={ui.subtitulo}>
            <Link href="/trilhas">Trilhas individuais</Link> / nova trilha
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioTrilha />
      </div>
      <p className={ui.ajuda}>Depois de criar, cadastre as etapas (um dia cada) na página da trilha.</p>
    </>
  );
}
