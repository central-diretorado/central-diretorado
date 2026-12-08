import { CATEGORIAS_DE_CURSO, ROTULOS_DAS_CATEGORIAS, type Curso, type ResumoDosCursos } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SeloArquivado } from '../../../componentes/Curso';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { exigirSessao } from '../../../lib/sessao';
import { filtrarCatalogo, lerFiltrosDoCatalogo, oficiaisQueFaltam } from '../../../lib/universidade';
import { IncluirCursosOficiais } from './AcoesDoCurso';

export const metadata: Metadata = { title: 'Universidade MK' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

/**
 * Tela 09 — Universidade MK: o catálogo de cursos da unidade, com quantas consultoras concluíram cada um. O
 * catálogo começa vazio; os 7 cursos oficiais entram com um botão (nada é presumido). Filtros em formulário GET.
 */
export default async function PaginaUniversidade({ searchParams }: PageProps<'/universidade'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ curso: ['ler'] })) notFound();

  const parametros = await searchParams;
  const filtros = lerFiltrosDoCatalogo({
    categoria: texto(parametros['categoria']),
    situacao: texto(parametros['situacao']),
  });
  // A unidade tem no máximo 100 cursos: a lista inteira vem de uma vez e os filtros são aplicados aqui, junto com
  // a conta dos oficiais que faltam (que considera os arquivados, como a API).
  const [todos, resumo] = await Promise.all([
    buscarNaApi<Curso[]>('/api/cursos?situacao=todos'),
    buscarNaApi<ResumoDosCursos>('/api/cursos/resumo'),
  ]);
  const cursos = filtrarCatalogo(todos, filtros);
  const faltam = oficiaisQueFaltam(todos);
  const podeCriar = sessao.pode({ curso: ['criar'] });
  const filtrando = filtros.categoria !== '' || filtros.situacao !== 'ativos';

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Universidade MK</h1>
          <p className={ui.subtitulo}>Cursos da unidade e o andamento de cada consultora.</p>
        </div>
        {podeCriar ? (
          <Link className={ui.botao} href="/universidade/novo">
            + Novo curso
          </Link>
        ) : null}
      </div>

      <div className={ui.grade}>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Cursos no catálogo</div>
          <div className={ui.indicadorValor}>{resumo.cursosAtivos}</div>
          <div className={ui.indicadorLegenda}>Sem contar os arquivados</div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Concluídos no mês</div>
          <div className={ui.indicadorValor}>{resumo.concluidosNoMes}</div>
          <div className={ui.indicadorLegenda}>Pela data de conclusão registrada</div>
        </div>
      </div>

      {podeCriar && faltam > 0 ? (
        <div className={ui.alertaInfo} role="status">
          <p>
            {faltam === 7
              ? 'O catálogo ainda não tem os 7 cursos oficiais da Universidade MK.'
              : `Faltam ${faltam} dos 7 cursos oficiais no catálogo.`}{' '}
            Eles entram com a categoria confirmada pela diretora.
          </p>
          <IncluirCursosOficiais quantidade={faltam} />
        </div>
      ) : null}

      <form className={ui.filtros} method="get" role="search">
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="categoria">
            Categoria
          </label>
          <select className={ui.entrada} id="categoria" name="categoria" defaultValue={filtros.categoria}>
            <option value="">Todas</option>
            {CATEGORIAS_DE_CURSO.map((categoria) => (
              <option key={categoria} value={categoria}>
                {ROTULOS_DAS_CATEGORIAS[categoria]}
              </option>
            ))}
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="situacao">
            Situação
          </label>
          <select className={ui.entrada} id="situacao" name="situacao" defaultValue={filtros.situacao}>
            <option value="ativos">No catálogo</option>
            <option value="arquivados">Arquivados</option>
            <option value="todos">Todos</option>
          </select>
        </div>
        <button className={ui.botaoSecundario} type="submit">
          Filtrar
        </button>
      </form>

      <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <th scope="col">Curso</th>
              <th scope="col" className={ui.colunaOpcional}>
                Categoria
              </th>
              <th scope="col">Concluído por</th>
              <th scope="col" className={ui.colunaOpcional}>
                Não realizado
              </th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cursos.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  {filtrando ? 'Nenhum curso encontrado com esses filtros.' : 'Nenhum curso no catálogo ainda.'}
                </td>
              </tr>
            ) : (
              cursos.map((curso) => (
                <tr key={curso.id}>
                  <td className={ui.textoLivre}>
                    {curso.titulo}
                    {curso.arquivadoEm ? (
                      <>
                        {' '}
                        <SeloArquivado />
                      </>
                    ) : null}
                  </td>
                  <td className={ui.colunaOpcional}>{ROTULOS_DAS_CATEGORIAS[curso.categoria]}</td>
                  <td>
                    {curso.concluidos} {curso.concluidos === 1 ? 'consultora' : 'consultoras'}
                  </td>
                  <td className={ui.colunaOpcional}>{curso.naoRealizados}</td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/universidade/${curso.id}`}>
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className={ui.ajuda}>
        Quem não tem registro num curso aparece como &quot;sem registro&quot;. As contas incluem consultoras arquivadas
        que tinham registro.
      </p>
    </>
  );
}
