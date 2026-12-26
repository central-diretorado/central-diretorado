import { COLUNAS_ORDENAVEIS_DE_CONSULTORAS, type Consultora, type Pagina } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../componentes/CabecalhoOrdenavel';
import { StatusOficial } from '../../../componentes/StatusOficial';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { aplicarOrdenacao, lerOrdenacao } from '../../../lib/ordenacao';
import { exigirSessao } from '../../../lib/sessao';
import { normalizarFiltroDeStatus, opcoesDoFiltroDeStatus } from '../../../lib/status-oficial';

export const metadata: Metadata = { title: 'Consultoras' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

/** Tela 02 — Consultoras. Os filtros são um formulário GET simples: funcionam até sem JavaScript. */
export default async function PaginaConsultoras({ searchParams }: PageProps<'/consultoras'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ consultora: ['ler'] })) notFound();

  const parametros = await searchParams;
  const busca = texto(parametros['busca']).slice(0, 100);
  const status = normalizarFiltroDeStatus(texto(parametros['status']));
  const situacao = ['ativas', 'arquivadas', 'todas'].includes(texto(parametros['situacao']))
    ? texto(parametros['situacao'])
    : 'ativas';
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DE_CONSULTORAS, {
    ordenarPor: 'nome',
    sentido: 'crescente',
  });

  const consulta = new URLSearchParams({ situacao, pagina: String(pagina), tamanhoPagina: '20' });
  if (busca) consulta.set('busca', busca);
  if (status) consulta.set('status', status);
  aplicarOrdenacao(consulta, ordenacao);
  const resultado = await buscarNaApi<Pagina<Consultora>>(`/api/consultoras?${consulta.toString()}`);
  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(consulta);
    proxima.set('pagina', String(numero));
    proxima.delete('tamanhoPagina');
    return `/consultoras?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Consultoras</h1>
          <p className={ui.subtitulo}>Cadastro único que conecta todas as outras áreas.</p>
        </div>
        {sessao.pode({ consultora: ['criar'] }) ? (
          <Link className={ui.botao} href="/consultoras/nova">
            + Nova
          </Link>
        ) : null}
      </div>

      <form className={ui.filtros} method="get" role="search">
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="busca">
            Buscar consultora
          </label>
          <input
            className={ui.entrada}
            id="busca"
            name="busca"
            placeholder="Nome ou código MK"
            defaultValue={busca}
            maxLength={100}
          />
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="status">
            Status
          </label>
          <select className={ui.entrada} id="status" name="status" defaultValue={status}>
            {opcoesDoFiltroDeStatus(status).map((opcao) => (
              <option key={opcao.valor} value={opcao.valor}>
                {opcao.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="situacao">
            Situação
          </label>
          <select className={ui.entrada} id="situacao" name="situacao" defaultValue={situacao}>
            {/* "ativas" na API é o cadastro não arquivado; na tela, "Ativas" é o status oficial (A1 a A3). */}
            <option value="ativas">Não arquivadas</option>
            <option value="arquivadas">Arquivadas</option>
            <option value="todas">Todas</option>
          </select>
        </div>
        <CamposDaOrdenacao ordenacao={ordenacao} />
        <button className={ui.botaoSecundario} type="submit">
          Filtrar
        </button>
      </form>

      <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <CabecalhoOrdenavel
                rotulo="Consultora"
                coluna="nome"
                caminho="/consultoras"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Código MK"
                coluna="codigoMk"
                caminho="/consultoras"
                consulta={consulta}
                ordenacao={ordenacao}
                className={ui.colunaOpcional}
              />
              <CabecalhoOrdenavel
                rotulo="Status"
                coluna="statusOficial"
                caminho="/consultoras"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <th scope="col" className={ui.colunaOpcional}>
                Iniciadora
              </th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  {busca || status
                    ? 'Nenhuma consultora encontrada com esses filtros.'
                    : 'Nenhuma consultora cadastrada.'}
                </td>
              </tr>
            ) : (
              resultado.itens.map((consultora) => (
                <tr key={consultora.id}>
                  <td className={ui.textoLivre}>
                    {consultora.nome}
                    {consultora.arquivadaEm ? (
                      <>
                        {' '}
                        <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivada</span>
                      </>
                    ) : null}
                  </td>
                  <td className={ui.colunaOpcional}>{consultora.codigoMk ?? '—'}</td>
                  <td>
                    <StatusOficial status={consultora.statusOficial} />
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{consultora.iniciadora?.nome ?? '—'}</td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/consultoras/${consultora.id}`}>
                      Ver perfil
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <nav className={ui.paginacao} aria-label="Paginação">
        <span>
          {resultado.total} {resultado.total === 1 ? 'consultora' : 'consultoras'} · página {resultado.pagina} de{' '}
          {totalDePaginas}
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
    </>
  );
}
