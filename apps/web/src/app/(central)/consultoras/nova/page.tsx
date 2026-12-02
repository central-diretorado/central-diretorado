import type { Consultora, Pagina } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioConsultora } from '../FormularioConsultora';

export const metadata: Metadata = { title: 'Nova consultora' };

export default async function PaginaNovaConsultora() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ consultora: ['criar'] })) notFound();
  const ativas = await buscarNaApi<Pagina<Consultora>>('/api/consultoras?situacao=ativas&tamanhoPagina=100');

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Nova consultora</h1>
          <p className={ui.subtitulo}>
            <Link href="/consultoras">Consultoras</Link> / nova
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioConsultora opcoesDeIniciadora={ativas.itens.map(({ id, nome }) => ({ id, nome }))} />
      </div>
    </>
  );
}
