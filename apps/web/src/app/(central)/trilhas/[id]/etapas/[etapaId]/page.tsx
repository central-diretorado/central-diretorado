import type { Trilha } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../../../lib/api-servidor';
import { exigirSessao } from '../../../../../../lib/sessao';
import { FormularioEtapa } from '../../../FormularioEtapa';

export const metadata: Metadata = { title: 'Etapa da trilha' };

/** Edição de uma etapa da trilha padrão. Os planos já criados não mudam: cada um tem a própria cópia. */
export default async function PaginaEtapaDaTrilha({ params }: PageProps<'/trilhas/[id]/etapas/[etapaId]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['editar'] })) notFound();
  const { id, etapaId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const trilha = await buscarNaApiOuNulo<Trilha>(`/api/trilhas/${id}`);
  const posicao = trilha?.etapas.findIndex((etapa) => etapa.id === etapaId) ?? -1;
  const etapa = trilha?.etapas[posicao];
  if (!trilha || !etapa || trilha.arquivadoEm !== null) notFound();

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>
            Etapa {posicao + 1}: {etapa.tema}
          </h1>
          <p className={ui.subtitulo}>
            <Link href="/trilhas">Trilhas individuais</Link> / <Link href={`/trilhas/${trilha.id}`}>{trilha.nome}</Link>{' '}
            / etapa
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioEtapa
          enderecoDasEtapas={`/api/trilhas/${trilha.id}/etapas`}
          etapa={etapa}
          voltarPara={`/trilhas/${trilha.id}`}
        />
      </div>
      <p className={ui.ajuda}>
        A mudança vale para os planos criados daqui em diante. Os planos em andamento mantêm a própria cópia.
      </p>
    </>
  );
}
