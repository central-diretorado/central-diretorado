import type { ConfiguracaoDeClientes } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioConfiguracao } from './FormularioConfiguracao';

export const metadata: Metadata = { title: 'Configurações de clientes' };

/** Nome que entra no texto do consentimento de ofertas. Definido uma vez pela unidade. */
export default async function PaginaConfiguracaoDeClientes() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ cliente: ['configurar'] })) notFound();
  const configuracao = await buscarNaApi<ConfiguracaoDeClientes>('/api/clientes/configuracao');

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Configurações de clientes</h1>
          <p className={ui.subtitulo}>
            <Link href="/clientes">Clientes</Link> / configurações
          </p>
        </div>
      </div>
      <section className={ui.cartao} aria-labelledby="titulo-nome">
        <h2 className={ui.secaoTitulo} id="titulo-nome">
          Nome no texto do consentimento
        </h2>
        <p className={ui.texto}>
          É o nome que a cliente vê no texto que aceita para receber ofertas. Sem ele, não dá para registrar o
          consentimento. Mudar o nome depois não altera os textos que as clientes já aceitaram.
        </p>
        <FormularioConfiguracao configuracao={configuracao} />
      </section>
    </>
  );
}
