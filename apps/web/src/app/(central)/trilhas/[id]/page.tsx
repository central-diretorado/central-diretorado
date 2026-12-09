import { MAXIMO_DE_ETAPAS, type PlanoIndividual, type Trilha } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { nomesDosVinculos } from '../../../../lib/referencias';
import { exigirSessao } from '../../../../lib/sessao';
import { ArquivarTrilha, DesarquivarTrilha, MoverEtapa, RemoverEtapa } from '../AcoesDasTrilhas';
import { FormularioEtapa } from '../FormularioEtapa';
import { FormularioTrilha } from '../FormularioTrilha';
import { TabelaDePlanos } from '../TabelaDePlanos';

export const metadata: Metadata = { title: 'Trilha' };

/**
 * Uma trilha padrão: dados, etapas (em ordem) e os planos criados com ela. Mudar a trilha não muda os planos já
 * criados: cada um tem a própria cópia das etapas.
 */
export default async function PaginaTrilha({ params }: PageProps<'/trilhas/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para trilha de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [trilha, planos] = await Promise.all([
    buscarNaApiOuNulo<Trilha>(`/api/trilhas/${id}`),
    buscarNaApi<PlanoIndividual[]>(`/api/trilhas/planos?trilhaId=${id}`),
  ]);
  if (!trilha) notFound();
  const nomes = await nomesDosVinculos(
    sessao,
    planos.map((plano) => ({ tipo: 'consultora' as const, id: plano.consultoraId })),
  );
  const arquivada = trilha.arquivadoEm !== null;
  const podeEditar = sessao.pode({ trilha: ['editar'] }) && !arquivada;
  const podeCriarPlano = sessao.pode({ trilha: ['criar'] }) && !arquivada && trilha.etapas.length > 0;
  const enderecoDasEtapas = `/api/trilhas/${trilha.id}/etapas`;
  const total = trilha.etapas.length;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{trilha.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/trilhas">Trilhas individuais</Link> / trilha padrão
            {arquivada ? (
              <>
                {' '}
                <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivada</span>
              </>
            ) : null}
          </p>
        </div>
        {sessao.pode({ trilha: ['editar'] }) ? (
          arquivada ? (
            <DesarquivarTrilha trilhaId={trilha.id} />
          ) : (
            <ArquivarTrilha trilhaId={trilha.id} />
          )
        ) : null}
      </div>

      {arquivada ? (
        <div className={ui.alertaInfo} role="status">
          Trilha arquivada: fica fora da lista, não aceita alterações e não gera planos novos. Os planos já criados
          continuam. Para mudar, desarquive.
        </div>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {podeEditar ? (
          <FormularioTrilha trilha={trilha} />
        ) : (
          <p className={`${ui.texto} ${ui.textoLivre}`}>{trilha.descricao ?? 'Sem descrição.'}</p>
        )}
      </section>

      <section aria-labelledby="titulo-etapas">
        <h2 className={ui.secaoTitulo} id="titulo-etapas">
          Etapas ({total} de no máximo {MAXIMO_DE_ETAPAS})
        </h2>
        <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Nº</th>
                <th scope="col">Tema</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Tarefa do dia
                </th>
                <th scope="col">Link</th>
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
                  <td className={ui.vazio} colSpan={5}>
                    Nenhuma etapa ainda. Cadastre os dias da trilha abaixo, na ordem.
                  </td>
                </tr>
              ) : (
                trilha.etapas.map((etapa, indice) => (
                  <tr key={etapa.id}>
                    <td>{indice + 1}</td>
                    <td className={ui.textoLivre}>
                      {podeEditar ? (
                        <Link href={`/trilhas/${trilha.id}/etapas/${etapa.id}`}>{etapa.tema}</Link>
                      ) : (
                        etapa.tema
                      )}
                    </td>
                    <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{etapa.tarefa ?? '—'}</td>
                    <td>
                      {etapa.link ? (
                        <a href={etapa.link} target="_blank" rel="noopener noreferrer">
                          Abrir link
                        </a>
                      ) : (
                        '—'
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
                          aviso={`Remover "${etapa.tema}" da trilha? Os planos já criados continuam com a própria cópia.`}
                        />
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {podeEditar && total < MAXIMO_DE_ETAPAS ? (
          <div className={ui.cartao}>
            <h3 className={ui.secaoTitulo}>Nova etapa</h3>
            <FormularioEtapa enderecoDasEtapas={enderecoDasEtapas} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="titulo-planos">
        <div className={ui.cabecalhoDaPagina}>
          <h2 className={ui.secaoTitulo} id="titulo-planos">
            Planos em andamento com esta trilha
          </h2>
          {podeCriarPlano ? (
            <Link className={ui.botao} href={`/trilhas/planos/novo?trilhaId=${trilha.id}`}>
              + Novo plano
            </Link>
          ) : null}
        </div>
        <TabelaDePlanos
          planos={planos}
          nomes={nomes}
          mostrarTrilha={false}
          vazio="Nenhum plano em andamento com esta trilha."
        />
      </section>
    </>
  );
}
