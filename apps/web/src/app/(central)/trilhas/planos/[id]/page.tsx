import { formatarDia, hojeNoFuso, MAXIMO_DE_ETAPAS, type PlanoIndividual } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../../lib/api-servidor';
import { nomeDoVinculo, nomesDosVinculos } from '../../../../../lib/referencias';
import { exigirSessao } from '../../../../../lib/sessao';
import {
  prazoVencido,
  ROTULOS_DAS_SITUACOES_DA_ETAPA,
  situacaoDaEtapa,
  textoDoProgresso,
  type SituacaoDaEtapa,
} from '../../../../../lib/trilhas';
import { ArquivarPlano, DesarquivarPlano, MarcarHoje, MoverEtapa, RemoverEtapa } from '../../AcoesDasTrilhas';
import { FormularioEtapa } from '../../FormularioEtapa';
import { FormularioPlano } from '../../FormularioPlano';

export const metadata: Metadata = { title: 'Plano individual' };

const CHIP_DA_SITUACAO: Readonly<Record<SituacaoDaEtapa, string>> = {
  executada: ui.chipSucesso ?? '',
  assistida: ui.chipDestaque ?? '',
  pendente: ui.chipNeutro ?? '',
};

/**
 * Plano individual de uma consultora: objetivo, prazo, progresso e as etapas com "assistiu x executou". As etapas são
 * a cópia da trilha feita na criação: ajustar aqui não muda a trilha padrão.
 */
export default async function PaginaPlano({ params }: PageProps<'/trilhas/planos/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['ler'] })) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const plano = await buscarNaApiOuNulo<PlanoIndividual>(`/api/trilhas/planos/${id}`);
  if (!plano) notFound();
  const consultora = { tipo: 'consultora', id: plano.consultoraId } as const;
  const nome = nomeDoVinculo(consultora, await nomesDosVinculos(sessao, [consultora]));
  const arquivado = plano.arquivadoEm !== null;
  const podeEditar = sessao.pode({ trilha: ['editar'] }) && !arquivado;
  const podeRegistrar = sessao.pode({ trilha: ['registrar'] }) && !arquivado;
  const enderecoDasEtapas = `/api/trilhas/planos/${plano.id}/etapas`;
  const total = plano.etapas.length;
  const vencido = prazoVencido(plano, hojeNoFuso());

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Plano de {nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/trilhas">Trilhas individuais</Link> / plano individual
            {arquivado ? (
              <>
                {' '}
                <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivado</span>
              </>
            ) : null}
          </p>
        </div>
        {sessao.pode({ trilha: ['editar'] }) ? (
          arquivado ? (
            <DesarquivarPlano planoId={plano.id} />
          ) : (
            <ArquivarPlano planoId={plano.id} />
          )
        ) : null}
      </div>

      {arquivado ? (
        <div className={ui.alertaInfo} role="status">
          Plano arquivado: fica só para consulta, com tudo o que foi registrado. Para mudar, desarquive.
        </div>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-resumo">
        <h2 className={ui.secaoTitulo} id="titulo-resumo">
          Resumo
        </h2>
        <dl className={ui.definicoes}>
          <div>
            <dt>Consultora</dt>
            <dd>
              <Link href={`/consultoras/${plano.consultoraId}`}>{nome}</Link>
            </dd>
          </div>
          <div>
            <dt>Trilha de origem</dt>
            <dd>
              <Link href={`/trilhas/${plano.trilhaId}`}>{plano.nomeDaTrilha}</Link>
            </dd>
          </div>
          <div>
            <dt>Progresso</dt>
            <dd>{textoDoProgresso(plano)}</dd>
          </div>
          <div>
            <dt>Prazo</dt>
            <dd>
              {formatarDia(plano.prazo)}
              {vencido ? (
                <>
                  {' '}
                  <span className={`${ui.chip} ${ui.chipAlerta}`}>Vencido</span>
                </>
              ) : null}
            </dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="titulo-etapas">
        <h2 className={ui.secaoTitulo} id="titulo-etapas">
          Etapas
        </h2>
        <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Nº</th>
                <th scope="col">Tema</th>
                <th scope="col">Situação</th>
                <th scope="col">Assistiu</th>
                <th scope="col">Executou</th>
                {podeEditar ? (
                  <th scope="col">
                    <span className="somente-leitor-de-tela">Ações</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {total === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={6}>
                    Nenhuma etapa neste plano.
                  </td>
                </tr>
              ) : (
                plano.etapas.map((etapa, indice) => {
                  const situacao = situacaoDaEtapa(etapa);
                  return (
                    <tr key={etapa.id}>
                      <td>{indice + 1}</td>
                      <td className={ui.textoLivre}>
                        <Link href={`/trilhas/planos/${plano.id}/etapas/${etapa.id}`}>{etapa.tema}</Link>
                      </td>
                      <td>
                        <span className={`${ui.chip} ${CHIP_DA_SITUACAO[situacao]}`}>
                          {ROTULOS_DAS_SITUACOES_DA_ETAPA[situacao]}
                        </span>
                      </td>
                      <td>
                        {etapa.assistidoEm || !podeRegistrar ? (
                          formatarDia(etapa.assistidoEm)
                        ) : (
                          <MarcarHoje planoId={plano.id} etapa={etapa} campo="assistidoEm" />
                        )}
                      </td>
                      <td>
                        {etapa.executadoEm || !podeRegistrar ? (
                          formatarDia(etapa.executadoEm)
                        ) : (
                          <MarcarHoje planoId={plano.id} etapa={etapa} campo="executadoEm" />
                        )}
                      </td>
                      {podeEditar ? (
                        <td>
                          {indice > 0 ? (
                            <MoverEtapa
                              enderecoDasEtapas={enderecoDasEtapas}
                              etapaId={etapa.id}
                              posicao={indice}
                              rotulo="Subir"
                            />
                          ) : null}
                          {indice < total - 1 ? (
                            <MoverEtapa
                              enderecoDasEtapas={enderecoDasEtapas}
                              etapaId={etapa.id}
                              posicao={indice + 2}
                              rotulo="Descer"
                            />
                          ) : null}
                          <RemoverEtapa
                            enderecoDasEtapas={enderecoDasEtapas}
                            etapaId={etapa.id}
                            aviso={`Remover "${etapa.tema}" deste plano? O que foi registrado nela sai junto (o histórico de alterações guarda). A trilha padrão não muda.`}
                          />
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <p className={ui.ajuda}>Abra a etapa para escolher outra data, escrever observações ou ajustar o conteúdo.</p>
        {podeEditar && total < MAXIMO_DE_ETAPAS ? (
          <div className={ui.cartao}>
            <h3 className={ui.secaoTitulo}>Nova etapa só neste plano</h3>
            <FormularioEtapa enderecoDasEtapas={enderecoDasEtapas} />
          </div>
        ) : null}
      </section>

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados do plano
        </h2>
        {podeEditar ? (
          <FormularioPlano plano={plano} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Objetivo</dt>
              <dd className={ui.textoLivre}>{plano.objetivo ?? '—'}</dd>
            </div>
            <div>
              <dt>Início</dt>
              <dd>{formatarDia(plano.inicio)}</dd>
            </div>
            <div>
              <dt>Observações</dt>
              <dd className={ui.textoLivre}>{plano.observacoes ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>
    </>
  );
}
