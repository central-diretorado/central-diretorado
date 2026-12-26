import {
  COLUNAS_ORDENAVEIS_DE_VENDAS,
  formatarDia,
  formatarReais,
  hojeNoFuso,
  mesDoDia,
  ROTULOS_DAS_SITUACOES_DA_VENDA,
  somarMeses,
  type Pagina,
  type ResumoDasVendas,
  type Venda,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../componentes/CabecalhoOrdenavel';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { formatarMes, lerMesDaUrl } from '../../../lib/metas';
import { aplicarOrdenacao, lerOrdenacao } from '../../../lib/ordenacao';
import { exigirSessao } from '../../../lib/sessao';
import { CHIP_DA_SITUACAO } from '../../../lib/vendas';

export const metadata: Metadata = { title: 'Vendas' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const SITUACOES: readonly string[] = ['todas', 'a_receber', 'recebidas', 'canceladas'];

/**
 * Tela 05 — Vendas da unidade: os indicadores do mês em reais e a lista das vendas. A venda começa na ficha da
 * cliente. Os indicadores não contam as vendas canceladas e não são os pontos oficiais (esses ficam nas Metas).
 */
export default async function PaginaVendas({ searchParams }: PageProps<'/vendas'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ venda: ['ler'] })) notFound();

  const parametros = await searchParams;
  const atual = mesDoDia(hojeNoFuso());
  const mes = lerMesDaUrl(texto(parametros['mes']), atual);
  const todosOsMeses = texto(parametros['periodo']) === 'todos';
  const situacao = SITUACOES.includes(texto(parametros['situacao'])) ? texto(parametros['situacao']) : 'todas';
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DE_VENDAS, {
    ordenarPor: 'data',
    sentido: 'decrescente',
  });

  const consulta = new URLSearchParams({ situacao, pagina: String(pagina), tamanhoPagina: '20' });
  if (!todosOsMeses) consulta.set('mes', mes);
  aplicarOrdenacao(consulta, ordenacao);
  const [resumo, resultado] = await Promise.all([
    buscarNaApi<ResumoDasVendas>(`/api/vendas/resumo?mes=${mes}`),
    buscarNaApi<Pagina<Venda>>(`/api/vendas?${consulta.toString()}`),
  ]);
  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  const filtrosDaTela = new URLSearchParams({ mes, situacao });
  if (todosOsMeses) filtrosDaTela.set('periodo', 'todos');
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(filtrosDaTela);
    proxima.set('pagina', String(numero));
    aplicarOrdenacao(proxima, ordenacao);
    return `/vendas?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Vendas</h1>
          <p className={ui.subtitulo}>
            Vendas às clientes, recebimentos e o que falta receber. Para registrar uma venda, abra a ficha da{' '}
            <Link href="/clientes">cliente</Link>.
          </p>
        </div>
        <span className={ui.acoes}>
          <Link className={ui.botaoSecundario} href="/clientes">
            Clientes
          </Link>
          {sessao.pode({ produto: ['ler'] }) ? (
            <Link className={ui.botaoSecundario} href="/vendas/produtos">
              Catálogo
            </Link>
          ) : null}
        </span>
      </div>

      <nav className={ui.paginacao} aria-label="Mês">
        <Link className={ui.linkDeAcao} href={`/vendas?mes=${somarMeses(mes, -1)}`}>
          ← {formatarMes(somarMeses(mes, -1))}
        </Link>
        <h2 className={ui.secaoTitulo}>{formatarMes(mes)}</h2>
        <Link className={ui.linkDeAcao} href={`/vendas?mes=${somarMeses(mes, 1)}`}>
          {formatarMes(somarMeses(mes, 1))} →
        </Link>
      </nav>
      {mes === atual ? null : (
        <p className={ui.ajuda}>
          <Link href="/vendas">Voltar para o mês atual</Link>
        </p>
      )}

      <div className={ui.grade}>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Vendido no mês</div>
          <div className={ui.indicadorValor}>{formatarReais(resumo.vendidoEmCentavos)}</div>
          <div className={ui.indicadorLegenda}>
            {resumo.quantidadeDeVendas} {resumo.quantidadeDeVendas === 1 ? 'venda' : 'vendas'} para{' '}
            {resumo.clientesAtendidas} {resumo.clientesAtendidas === 1 ? 'cliente' : 'clientes'}
          </div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Recebido no mês</div>
          <div className={ui.indicadorValor}>{formatarReais(resumo.recebidoNoMesEmCentavos)}</div>
          <div className={ui.indicadorLegenda}>Pagamentos com data no mês, de vendas de qualquer mês.</div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>A receber</div>
          <div className={ui.indicadorValor}>{formatarReais(resumo.aReceberEmCentavos)}</div>
          <div className={ui.indicadorLegenda}>
            Hoje, de todos os meses.{' '}
            <Link href={`/vendas?mes=${mes}&periodo=todos&situacao=a_receber`}>Ver as vendas</Link>
          </div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Lucro bruto do mês</div>
          <div className={ui.indicadorValor}>{formatarReais(resumo.lucroBrutoEmCentavos)}</div>
          <div className={ui.indicadorLegenda}>
            {resumo.itensSemCusto > 0
              ? `${resumo.itensSemCusto} ${resumo.itensSemCusto === 1 ? 'item está' : 'itens estão'} sem custo: o lucro não é calculado. Custo conhecido: ${formatarReais(resumo.custoEmCentavos)}.`
              : `Vendido menos o custo (${formatarReais(resumo.custoEmCentavos)}).`}
          </div>
        </div>
      </div>
      <p className={ui.ajuda}>
        As vendas canceladas não entram nos indicadores. Estes valores não são os pontos oficiais: esses ficam nas
        Metas.
      </p>

      <form className={ui.filtros} method="get" role="search">
        <input type="hidden" name="mes" value={mes} />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="periodo">
            Período
          </label>
          <select className={ui.entrada} id="periodo" name="periodo" defaultValue={todosOsMeses ? 'todos' : 'mes'}>
            <option value="mes">{formatarMes(mes)}</option>
            <option value="todos">Todos os meses</option>
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="situacao">
            Situação
          </label>
          <select className={ui.entrada} id="situacao" name="situacao" defaultValue={situacao}>
            <option value="todas">Todas</option>
            <option value="a_receber">A receber</option>
            <option value="recebidas">Recebidas</option>
            <option value="canceladas">Canceladas</option>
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
                rotulo="Dia"
                coluna="data"
                caminho="/vendas"
                consulta={filtrosDaTela}
                ordenacao={ordenacao}
              />
              <th scope="col">Cliente</th>
              <th scope="col">Total</th>
              <th scope="col" className={ui.colunaOpcional}>
                Falta receber
              </th>
              <th scope="col">Situação</th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={6}>
                  {situacao !== 'todas' || todosOsMeses
                    ? 'Nenhuma venda encontrada com esses filtros.'
                    : `Nenhuma venda em ${formatarMes(mes)}.`}
                </td>
              </tr>
            ) : (
              resultado.itens.map((venda) => (
                <tr key={venda.id}>
                  <td>{formatarDia(venda.data)}</td>
                  <td className={ui.textoLivre}>{venda.nomeDaCliente}</td>
                  <td>{formatarReais(venda.totalEmCentavos)}</td>
                  <td className={ui.colunaOpcional}>
                    {venda.situacao === 'cancelada' ? '—' : formatarReais(venda.saldoEmCentavos)}
                  </td>
                  <td>
                    <span className={`${ui.chip} ${ui[CHIP_DA_SITUACAO[venda.situacao]]}`}>
                      {ROTULOS_DAS_SITUACOES_DA_VENDA[venda.situacao]}
                    </span>
                  </td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/vendas/${venda.id}`}>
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
          {resultado.total} {resultado.total === 1 ? 'venda' : 'vendas'} · página {resultado.pagina} de {totalDePaginas}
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
