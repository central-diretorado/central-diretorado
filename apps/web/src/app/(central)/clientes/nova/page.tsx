import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioCliente } from '../FormularioCliente';

export const metadata: Metadata = { title: 'Nova cliente' };

export default async function PaginaNovaCliente() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ cliente: ['criar'] })) notFound();

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Nova cliente</h1>
          <p className={ui.subtitulo}>
            <Link href="/clientes">Clientes</Link> / nova
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioCliente />
      </div>
    </>
  );
}
