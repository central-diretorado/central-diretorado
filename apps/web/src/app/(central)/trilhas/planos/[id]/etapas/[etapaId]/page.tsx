import { formatarDia, type PlanoIndividual } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../../../../lib/api-servidor';
import { exigirSessao } from '../../../../../../../lib/sessao';
import { FormularioEtapa } from '../../../../FormularioEtapa';
import { RegistroDaEtapa } from '../../../../RegistroDaEtapa';

export const metadata: Metadata = { title: 'Etapa do plano' };

/**
 * Uma etapa do plano individual: o conteúdo, o registro "assistiu x executou" com datas e observações, e o ajuste
 * do conteúdo só neste plano (a trilha padrão não muda).
 */
export default async function PaginaEtapaDoPlano({ params }: PageProps<'/trilhas/planos/[id]/etapas/[etapaId]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['ler'] })) notFound();
  const { id, etapaId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const plano = await buscarNaApiOuNulo<PlanoIndividual>(`/api/trilhas/planos/${id}`);
  const posicao = plano?.etapas.findIndex((etapa) => etapa.id === etapaId) ?? -1;
  const etapa = plano?.etapas[posicao];
  if (!plano || !etapa) notFound();
  const arquivado = plano.arquivadoEm !== null;
  const podeRegistrar = sessao.pode({ trilha: ['registrar'] }) && !arquivado;
  const podeEditar = sessao.pode({ trilha: ['editar'] }) && !arquivado;
  const voltar = `/trilhas/planos/${plano.id}`;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>
            Etapa {posicao + 1}: {etapa.tema}
          </h1>
          <p className={ui.subtitulo}>
            <Link href="/trilhas">Trilhas individuais</Link> / <Link href={voltar}>plano individual</Link> / etapa
          </p>
        </div>
      </div>

      <section className={ui.cartao} aria-labelledby="titulo-conteudo">
        <h2 className={ui.secaoTitulo} id="titulo-conteudo">
          Conteúdo
        </h2>
        <dl className={ui.definicoes}>
          <div>
            <dt>Conteúdo</dt>
            <dd className={ui.textoLivre}>{etapa.conteudo ?? '—'}</dd>
          </div>
          <div>
            <dt>Tarefa do dia</dt>
            <dd className={ui.textoLivre}>{etapa.tarefa ?? '—'}</dd>
          </div>
          <div>
            <dt>Link</dt>
            <dd>
              {etapa.link ? (
                <a href={etapa.link} target="_blank" rel="noopener noreferrer">
                  {etapa.link}
                </a>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
      </section>

      <section className={ui.cartao} aria-labelledby="titulo-registro">
        <h2 className={ui.secaoTitulo} id="titulo-registro">
          Assistiu x executou
        </h2>
        {podeRegistrar ? (
          <RegistroDaEtapa planoId={plano.id} etapa={etapa} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Assistiu em</dt>
              <dd>{formatarDia(etapa.assistidoEm)}</dd>
            </div>
            <div>
              <dt>Executou em</dt>
              <dd>{formatarDia(etapa.executadoEm)}</dd>
            </div>
            <div>
              <dt>Observações</dt>
              <dd className={ui.textoLivre}>{etapa.observacoes ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>

      {podeEditar ? (
        <section className={ui.cartao} aria-labelledby="titulo-ajuste">
          <h2 className={ui.secaoTitulo} id="titulo-ajuste">
            Ajustar o conteúdo neste plano
          </h2>
          <FormularioEtapa
            enderecoDasEtapas={`/api/trilhas/planos/${plano.id}/etapas`}
            etapa={etapa}
            voltarPara={voltar}
          />
          <p className={ui.ajuda}>Só este plano muda. O registro de assistiu e executou continua.</p>
        </section>
      ) : null}
    </>
  );
}
