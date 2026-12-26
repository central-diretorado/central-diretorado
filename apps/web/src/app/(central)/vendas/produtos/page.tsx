import { COLUNAS_ORDENAVEIS_DE_PRODUTOS, formatarReais, type Pagina, type Produto } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../../componentes/CabecalhoOrdenavel';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../../lib/api-servidor';
import { aplicarOrdenacao, lerOrdenacao } from '../../../../lib/ordenacao';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioProduto } from './FormularioProduto';

export const metadata: Metadata = { title: 'Catálogo' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const SITUACOES: readonly string[] = ['ativos', 'arquivados', 'todos'];

/** Tela 05 — Catálogo de produtos da unidade, com preço e custo. A venda escolhe os itens daqui. */
export default async function PaginaCatalogo({ searchParams }: PageProps<'/vendas/produtos'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ produto: ['ler'] })) notFound();

  const parametros = await searchParams;
  const busca = texto(parametros['busca']).slice(0, 100);
  const situacao = SITUACOES.includes(texto(parametros['situacao'])) ? texto(parametros['situacao']) : 'ativos';
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DE_PRODUTOS, {
    ordenarPor: 'nome',
    sentido: 'crescente',
  });

  const consulta = new URLSearchParams({ situacao, pagina: String(pagina), tamanhoPagina: '20' });
  if (busca) consulta.set('busca', busca);
  aplicarOrdenacao(consulta, ordenacao);
  const resultado = await buscarNaApi<Pagina<Produto>>(`/api/produtos?${consulta.toString()}`);
  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(consulta);
    proxima.set('pagina', String(numero));
    proxima.delete('tamanhoPagina');
    return `/vendas/produtos?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Catálogo</h1>
          <p className={ui.subtitulo}>
            <Link href="/vendas">Vendas</Link> / produtos, preço e custo
          </p>
        </div>
      </div>

      <div className={ui.pilha}>
        {sessao.pode({ produto: ['criar'] }) ? (
          <section className={ui.cartao} aria-labelledby="titulo-novo-produto">
            <h2 className={ui.secaoTitulo} id="titulo-novo-produto">
              Novo produto
            </h2>
            <FormularioProduto />
          </section>
        ) : null}

        <form className={ui.filtros} method="get" role="search">
          <div className={ui.campo}>
            <label className={ui.rotulo} htmlFor="busca">
              Buscar produto
            </label>
            <input className={ui.entrada} id="busca" name="busca" defaultValue={busca} maxLength={100} />
          </div>
          <div className={ui.campo}>
            <label className={ui.rotulo} htmlFor="situacao">
              Situação
            </label>
            <select className={ui.entrada} id="situacao" name="situacao" defaultValue={situacao}>
              <option value="ativos">Ativos</option>
              <option value="arquivados">Arquivados</option>
              <option value="todos">Todos</option>
            </select>
          </div>
          <CamposDaOrdenacao ordenacao={ordenacao} />
          <button className={ui.botaoSecundario} type="submit">
            Filtrar
          </button>
        </form>
      </div>

      <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <CabecalhoOrdenavel
                rotulo="Produto"
                coluna="nome"
                caminho="/vendas/produtos"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Preço"
                coluna="precoEmCentavos"
                caminho="/vendas/produtos"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <th scope="col" className={ui.colunaOpcional}>
                Custo
              </th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={4}>
                  {busca || situacao !== 'ativos'
                    ? 'Nenhum produto encontrado com esses filtros.'
                    : 'Nenhum produto cadastrado.'}
                </td>
              </tr>
            ) : (
              resultado.itens.map((produto) => (
                <tr key={produto.id}>
                  <td className={ui.textoLivre}>
                    {produto.nome}
                    {produto.arquivadoEm ? (
                      <>
                        {' '}
                        <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivado</span>
                      </>
                    ) : null}
                  </td>
                  <td>{formatarReais(produto.precoEmCentavos)}</td>
                  <td className={ui.colunaOpcional}>{formatarReais(produto.custoEmCentavos)}</td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/vendas/produtos/${produto.id}`}>
                      Abrir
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
          {resultado.total} {resultado.total === 1 ? 'produto' : 'produtos'} · página {resultado.pagina} de{' '}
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
