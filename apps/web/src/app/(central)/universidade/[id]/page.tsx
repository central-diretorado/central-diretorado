import {
  formatarDia,
  ROTULOS_DAS_CATEGORIAS,
  ROTULOS_DOS_STATUS_DO_CURSO,
  STATUS_DO_CURSO,
  type Consultora,
  type Curso,
  type Pagina,
  type RegistroDeCurso,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChipDoStatusDoCurso, SeloArquivado } from '../../../../componentes/Curso';
import { RegistrarCurso } from '../../../../componentes/RegistrarCurso';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo, buscarNaApiSeDisponivel } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { lerFiltroDeStatus, registrosPor, statusDe } from '../../../../lib/universidade';
import { ArquivarCurso, DesarquivarCurso } from '../AcoesDoCurso';
import { FormularioCurso } from '../FormularioCurso';

export const metadata: Metadata = { title: 'Curso' };

const TAMANHO_DA_PAGINA = 100;

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

/**
 * Tela 09 — um curso: dados, arquivamento e o status de cada consultora (vínculo individual). As consultoras vêm
 * da equipe (não arquivadas, 100 por página) e os registros, do desenvolvimento, só para as consultoras da página.
 * Se a equipe cair, o curso abre com um aviso no lugar da lista (ADR 0021).
 */
export default async function PaginaCurso({ params, searchParams }: PageProps<'/universidade/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ curso: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para curso de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const parametrosDaUrl = await searchParams;
  const filtroDeStatus = lerFiltroDeStatus(texto(parametrosDaUrl['status']));
  const pagina = Math.max(1, Number.parseInt(texto(parametrosDaUrl['pagina']), 10) || 1);

  const [curso, consultoras] = await Promise.all([
    buscarNaApiOuNulo<Curso>(`/api/cursos/${id}`),
    sessao.pode({ consultora: ['ler'] })
      ? buscarNaApiSeDisponivel<Pagina<Consultora>>(
          `/api/consultoras?situacao=ativas&tamanhoPagina=${TAMANHO_DA_PAGINA}&pagina=${pagina}`,
        )
      : undefined,
  ]);
  if (!curso) notFound();

  const ids = consultoras?.itens.map((consultora) => consultora.id) ?? [];
  const registros =
    ids.length > 0
      ? await buscarNaApi<RegistroDeCurso[]>(`/api/cursos/${id}/registros?consultoraIds=${ids.join(',')}`)
      : [];
  const porConsultora = registrosPor(registros, 'consultoraId');
  const linhas = (consultoras?.itens ?? []).filter(
    (consultora) => filtroDeStatus === '' || statusDe(porConsultora.get(consultora.id)) === filtroDeStatus,
  );
  const arquivado = curso.arquivadoEm !== null;
  const podeEditar = sessao.pode({ curso: ['editar'] });
  const podeRegistrar = sessao.pode({ curso: ['registrar'] }) && !arquivado;
  const totalDePaginas = consultoras ? Math.max(1, Math.ceil(consultoras.total / consultoras.tamanhoPagina)) : 1;
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams({ pagina: String(numero) });
    if (filtroDeStatus) proxima.set('status', filtroDeStatus);
    return `/universidade/${id}?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{curso.titulo}</h1>
          <p className={ui.subtitulo}>
            <Link href="/universidade">Universidade MK</Link> / {ROTULOS_DAS_CATEGORIAS[curso.categoria]}
            {arquivado ? (
              <>
                {' '}
                <SeloArquivado />
              </>
            ) : null}
          </p>
        </div>
        {podeEditar ? arquivado ? <DesarquivarCurso cursoId={curso.id} /> : <ArquivarCurso cursoId={curso.id} /> : null}
      </div>

      <div className={ui.grade}>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Concluído por</div>
          <div className={ui.indicadorValor}>{curso.concluidos}</div>
          <div className={ui.indicadorLegenda}>Consultoras com o curso concluído</div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Não realizado</div>
          <div className={ui.indicadorValor}>{curso.naoRealizados}</div>
          <div className={ui.indicadorLegenda}>Marcadas como não realizado</div>
        </div>
      </div>

      {arquivado ? (
        <div className={ui.alertaInfo} role="status">
          Curso arquivado: fica fora do catálogo e não aceita alterações. Os registros das consultoras continuam.
        </div>
      ) : null}

      {podeEditar && !arquivado ? (
        <section className={ui.cartao} aria-labelledby="titulo-dados">
          <h2 className={ui.secaoTitulo} id="titulo-dados">
            Dados do curso
          </h2>
          <FormularioCurso curso={curso} />
        </section>
      ) : null}

      {consultoras === undefined ? null : (
        <section className={ui.cartao} aria-labelledby="titulo-consultoras">
          <h2 className={ui.secaoTitulo} id="titulo-consultoras">
            Consultoras
          </h2>
          <form className={ui.filtros} method="get" role="search">
            <div className={ui.campo}>
              <label className={ui.rotulo} htmlFor="status">
                Status no curso
              </label>
              <select className={ui.entrada} id="status" name="status" defaultValue={filtroDeStatus}>
                <option value="">Todos</option>
                {STATUS_DO_CURSO.map((valor) => (
                  <option key={valor} value={valor}>
                    {ROTULOS_DOS_STATUS_DO_CURSO[valor]}
                  </option>
                ))}
              </select>
            </div>
            <button className={ui.botaoSecundario} type="submit">
              Filtrar
            </button>
          </form>
          <div className={ui.envoltorioTabela}>
            <table className={ui.tabela}>
              <thead>
                <tr>
                  <th scope="col">Consultora</th>
                  <th scope="col">Status</th>
                  <th scope="col" className={ui.colunaOpcional}>
                    Concluído em
                  </th>
                  <th scope="col" className={ui.colunaOpcional}>
                    Observações
                  </th>
                  {podeRegistrar ? (
                    <th scope="col">
                      <span className="somente-leitor-de-tela">Ação</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {consultoras === null ? (
                  <tr>
                    <td className={ui.vazio} colSpan={5}>
                      Não foi possível carregar as consultoras agora. Tente de novo em instantes.
                    </td>
                  </tr>
                ) : linhas.length === 0 ? (
                  <tr>
                    <td className={ui.vazio} colSpan={5}>
                      {filtroDeStatus
                        ? 'Nenhuma consultora com esse status nesta página.'
                        : 'Nenhuma consultora cadastrada.'}
                    </td>
                  </tr>
                ) : (
                  linhas.map((consultora) => {
                    const registro = porConsultora.get(consultora.id);
                    return (
                      <tr key={consultora.id}>
                        <td className={ui.textoLivre}>
                          <Link href={`/consultoras/${consultora.id}`}>{consultora.nome}</Link>
                        </td>
                        <td>
                          <ChipDoStatusDoCurso status={statusDe(registro)} />
                        </td>
                        <td className={ui.colunaOpcional}>{formatarDia(registro?.concluidoEm)}</td>
                        <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{registro?.observacoes ?? '—'}</td>
                        {podeRegistrar ? (
                          <td>
                            <RegistrarCurso
                              cursoId={curso.id}
                              consultoraId={consultora.id}
                              registro={registro}
                              descricao={consultora.nome}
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
          {consultoras && totalDePaginas > 1 ? (
            <nav className={ui.paginacao} aria-label="Paginação">
              <span>
                {consultoras.total} consultoras · página {consultoras.pagina} de {totalDePaginas}
              </span>
              <span className={ui.acoes}>
                {pagina > 1 ? (
                  <Link className={ui.botaoSecundario} href={linkDaPagina(pagina - 1)}>
                    Anterior
                  </Link>
                ) : null}
                {pagina < totalDePaginas ? (
                  <Link className={ui.botaoSecundario} href={linkDaPagina(pagina + 1)}>
                    Próxima
                  </Link>
                ) : null}
              </span>
            </nav>
          ) : null}
        </section>
      )}
    </>
  );
}
