import { formatarDia, type Cliente, type Pagina, type Produto, type Venda } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { linhasDaVenda } from '../../../../lib/vendas';
import { FormularioVenda, type ProdutoParaVenda } from './FormularioVenda';

export const metadata: Metadata = { title: 'Nova venda' };

const ID = /^[0-9a-f-]{36}$/i;
/** Teto de produtos ativos listados no formulário (10 páginas de 100). */
const PAGINAS_DO_CATALOGO = 10;

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

async function produtosAtivos(): Promise<ProdutoParaVenda[]> {
  const produtos: ProdutoParaVenda[] = [];
  for (let pagina = 1; pagina <= PAGINAS_DO_CATALOGO; pagina += 1) {
    const resultado = await buscarNaApi<Pagina<Produto>>(
      `/api/produtos?situacao=ativos&tamanhoPagina=100&pagina=${pagina}`,
    );
    for (const { id, nome, precoEmCentavos, custoEmCentavos } of resultado.itens) {
      produtos.push({ id, nome, precoEmCentavos, custoEmCentavos });
    }
    if (pagina * resultado.tamanhoPagina >= resultado.total) break;
  }
  return produtos;
}

/**
 * Tela 05 — Nova venda, sempre a partir da ficha da cliente (`?cliente=`). Com `&substitui=`, é o "Registrar de
 * novo" de uma venda cancelada: os itens dela já vêm preenchidos e a nova guarda qual substituiu.
 */
export default async function PaginaNovaVenda({ searchParams }: PageProps<'/vendas/nova'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ venda: ['criar'] })) notFound();
  const parametros = await searchParams;
  const clienteId = texto(parametros['cliente']);
  const substitui = texto(parametros['substitui']);
  if (!ID.test(clienteId)) notFound();

  const [cliente, cancelada, produtos] = await Promise.all([
    buscarNaApiOuNulo<Cliente>(`/api/clientes/${clienteId}`),
    ID.test(substitui) ? buscarNaApiOuNulo<Venda>(`/api/vendas/${substitui}`) : null,
    produtosAtivos(),
  ]);
  if (!cliente) notFound();

  // Só substitui uma venda cancelada desta cliente que ainda não foi registrada de novo; senão, venda comum.
  const substituida =
    cancelada?.situacao === 'cancelada' && cancelada.clienteId === cliente.id && !cancelada.substituidaPorVendaId
      ? cancelada
      : null;
  const ativos = new Set(produtos.map((produto) => produto.id));
  const linhas = substituida ? linhasDaVenda(substituida) : [];
  const indisponiveis = substituida ? substituida.itens.filter((item) => !ativos.has(item.produtoId)) : [];
  const linhasIniciais = linhas.map((linha) => (ativos.has(linha.produtoId) ? linha : { ...linha, produtoId: '' }));

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Nova venda</h1>
          <p className={ui.subtitulo}>
            <Link href="/clientes">Clientes</Link> / <Link href={`/clientes/${cliente.id}`}>{cliente.nome}</Link> / nova
            venda
          </p>
        </div>
      </div>

      {cliente.arquivadaEm ? (
        <div className={ui.alertaInfo} role="status">
          A ficha desta cliente está arquivada. Desarquive a ficha para registrar uma venda.
        </div>
      ) : produtos.length === 0 ? (
        <div className={ui.alertaInfo} role="status">
          O catálogo não tem produtos ativos.{' '}
          {sessao.pode({ produto: ['criar'] }) ? (
            <Link href="/vendas/produtos">Cadastre os produtos no catálogo</Link>
          ) : (
            'Peça à diretora para cadastrar os produtos no catálogo'
          )}{' '}
          antes de registrar a venda.
        </div>
      ) : (
        <div className={`${ui.cartao} ${ui.pilha}`}>
          {substituida ? (
            <div className={ui.alertaInfo} role="note">
              Registrando de novo a <Link href={`/vendas/${substituida.id}`}>venda cancelada</Link> de{' '}
              {formatarDia(substituida.data)}. Confira os itens e os valores.
              {indisponiveis.length > 0
                ? ` Saíram do catálogo: ${indisponiveis.map((item) => item.nomeDoProduto).join(', ')}. Escolha outro produto nesses itens.`
                : ''}
            </div>
          ) : null}
          <FormularioVenda
            clienteId={cliente.id}
            produtos={produtos}
            linhasIniciais={linhasIniciais}
            substituiVendaId={substituida?.id}
          />
        </div>
      )}
    </>
  );
}
