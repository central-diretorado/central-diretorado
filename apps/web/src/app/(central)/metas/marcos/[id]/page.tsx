import { formatarDia, type Marco } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../../lib/api-servidor';
import { exigirSessao } from '../../../../../lib/sessao';
import { ArquivarMarco, DesarquivarMarco } from '../../AcoesDasMetas';
import { FormularioMarco } from '../../FormularioMarco';

export const metadata: Metadata = { title: 'Marco' };

/** Um marco de carreira: dados, edição e arquivamento. Arquivado fica só para consulta. */
export default async function PaginaMarco({ params }: PageProps<'/metas/marcos/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ meta: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para marco de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const marco = await buscarNaApiOuNulo<Marco>(`/api/metas/marcos/${id}`);
  if (!marco) notFound();
  const arquivado = marco.arquivadoEm !== null;
  const podeEditar = sessao.pode({ meta: ['editar'] });

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{marco.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/metas">Metas</Link> / marco de carreira
            {arquivado ? (
              <>
                {' '}
                <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivado</span>
              </>
            ) : null}
          </p>
        </div>
        {podeEditar ? arquivado ? <DesarquivarMarco marcoId={marco.id} /> : <ArquivarMarco marcoId={marco.id} /> : null}
      </div>

      {arquivado ? (
        <div className={ui.alertaInfo} role="status">
          Marco arquivado: fica fora da lista e não aceita alterações. Para mudar, desarquive.
        </div>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {podeEditar && !arquivado ? (
          <FormularioMarco marco={marco} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Critério</dt>
              <dd className={ui.textoLivre}>{marco.criterio ?? '—'}</dd>
            </div>
            <div>
              <dt>Data-alvo</dt>
              <dd>{formatarDia(marco.dataAlvo)}</dd>
            </div>
            <div>
              <dt>Alcançado em</dt>
              <dd>{marco.alcancadoEm ? formatarDia(marco.alcancadoEm) : 'Ainda não'}</dd>
            </div>
            <div>
              <dt>Observações</dt>
              <dd className={ui.textoLivre}>{marco.observacoes ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>
      <p className={ui.ajuda}>
        O sistema não calcula se o marco foi alcançado: o critério de carreira ainda precisa ser confirmado no
        regulamento.
      </p>
    </>
  );
}
