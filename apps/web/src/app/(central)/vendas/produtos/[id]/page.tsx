import { formatarReais, type Produto } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../../lib/api-servidor';
import { formatarMomento } from '../../../../../lib/reativacao';
import { exigirSessao } from '../../../../../lib/sessao';
import { ArquivarProduto, DesarquivarProduto } from '../AcoesDosProdutos';
import { FormularioProduto } from '../FormularioProduto';

export const metadata: Metadata = { title: 'Produto' };

/** Tela 05 — Um produto do catálogo: editar, arquivar e desarquivar. */
export default async function PaginaProduto({ params }: PageProps<'/vendas/produtos/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ produto: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para produto de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const produto = await buscarNaApiOuNulo<Produto>(`/api/produtos/${id}`);
  if (!produto) notFound();

  const arquivado = Boolean(produto.arquivadoEm);
  const podeEditar = sessao.pode({ produto: ['editar'] });

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{produto.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/vendas">Vendas</Link> / <Link href="/vendas/produtos">Catálogo</Link> /{' '}
            {arquivado ? <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivado</span> : 'produto'}
          </p>
        </div>
        {podeEditar ? (
          <span className={ui.acoes}>
            {arquivado ? <DesarquivarProduto produtoId={produto.id} /> : <ArquivarProduto produtoId={produto.id} />}
          </span>
        ) : null}
      </div>

      {arquivado ? (
        <div className={ui.alertaInfo} role="status">
          Arquivado em {formatarMomento(produto.arquivadoEm)}: não aparece nas vendas novas. Desarquive para alterar.
        </div>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {podeEditar && !arquivado ? (
          <>
            <FormularioProduto produto={produto} />
            <p className={ui.ajuda}>Mudar o preço ou o custo aqui não muda as vendas já registradas.</p>
          </>
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Preço de venda</dt>
              <dd>{formatarReais(produto.precoEmCentavos)}</dd>
            </div>
            <div>
              <dt>Custo</dt>
              <dd>{formatarReais(produto.custoEmCentavos)}</dd>
            </div>
          </dl>
        )}
      </section>
    </>
  );
}
