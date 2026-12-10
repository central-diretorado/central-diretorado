import {
  formatarDia,
  formatarReais,
  ROTULOS_DAS_SITUACOES_DA_VENDA,
  ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO,
  ROTULOS_DOS_TIPOS_DE_MOVIMENTO,
  type Venda,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { formatarMomento } from '../../../../lib/reativacao';
import { exigirSessao } from '../../../../lib/sessao';
import { CHIP_DA_SITUACAO, lucroDaVenda } from '../../../../lib/vendas';
import { CancelamentoDaVenda, RegistroDeRecebimento, RemoverRecebimento } from './AcoesDaVenda';

export const metadata: Metadata = { title: 'Venda' };

/**
 * Tela 05 — Uma venda: itens, valores, recebimentos e estornos. Venda não se edita: para corrigir, cancela-se com
 * o motivo e registra-se de novo; as duas ficam ligadas (ADR 0031).
 */
export default async function PaginaVenda({ params }: PageProps<'/vendas/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ venda: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para venda de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const venda = await buscarNaApiOuNulo<Venda>(`/api/vendas/${id}`);
  if (!venda) notFound();

  const cancelada = venda.cancelamento !== null;
  const podeEditar = sessao.pode({ venda: ['editar'] });
  const lucro = lucroDaVenda(venda);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Venda de {formatarDia(venda.data)}</h1>
          <p className={ui.subtitulo}>
            <Link href="/vendas">Vendas</Link> /{' '}
            <Link href={`/clientes/${venda.clienteId}`}>{venda.nomeDaCliente}</Link> /{' '}
            <span className={`${ui.chip} ${ui[CHIP_DA_SITUACAO[venda.situacao]]}`}>
              {ROTULOS_DAS_SITUACOES_DA_VENDA[venda.situacao]}
            </span>
          </p>
        </div>
      </div>

      {venda.cancelamento ? (
        <div className={ui.alertaInfo} role="status">
          Cancelada em {formatarMomento(venda.cancelamento.canceladaEm)} por {venda.cancelamento.canceladaPorNome}.
          Motivo: {ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO[venda.cancelamento.motivo].toLowerCase()}. Não entra nos
          indicadores.{' '}
          {venda.substituidaPorVendaId ? (
            <Link href={`/vendas/${venda.substituidaPorVendaId}`}>Abrir a venda que a substituiu</Link>
          ) : sessao.pode({ venda: ['criar'] }) ? (
            <Link href={`/vendas/nova?cliente=${venda.clienteId}&substitui=${venda.id}`}>Registrar de novo</Link>
          ) : null}
        </div>
      ) : null}
      {venda.substituiVendaId ? (
        <p className={ui.ajuda}>
          Esta venda substitui uma <Link href={`/vendas/${venda.substituiVendaId}`}>venda cancelada</Link>.
        </p>
      ) : null}

      <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-itens">
        <h2 className={ui.secaoTitulo} id="titulo-itens">
          Itens
        </h2>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Produto</th>
                <th scope="col">Qtd.</th>
                <th scope="col">Preço de cada</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Custo de cada
                </th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {venda.itens.map((item) => (
                <tr key={item.id}>
                  <td className={ui.textoLivre}>{item.nomeDoProduto}</td>
                  <td>{item.quantidade}</td>
                  <td>{formatarReais(item.precoUnitarioEmCentavos)}</td>
                  <td className={ui.colunaOpcional}>{formatarReais(item.custoUnitarioEmCentavos)}</td>
                  <td>{formatarReais(item.totalEmCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className={ui.definicoes}>
          <div>
            <dt>Total</dt>
            <dd>{formatarReais(venda.totalEmCentavos)}</dd>
          </div>
          <div>
            <dt>Recebido</dt>
            <dd>{formatarReais(venda.recebidoEmCentavos)}</dd>
          </div>
          <div>
            <dt>Falta receber</dt>
            <dd>{cancelada ? '—' : formatarReais(venda.saldoEmCentavos)}</dd>
          </div>
          <div>
            <dt>Lucro bruto</dt>
            <dd>{lucro === null ? 'Sem cálculo: há item sem custo' : formatarReais(lucro)}</dd>
          </div>
          <div>
            <dt>Registrada</dt>
            <dd>
              {formatarMomento(venda.criadoEm)} por {venda.registradaPorNome}
            </dd>
          </div>
        </dl>
      </section>

      <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-recebimentos">
        <h2 className={ui.secaoTitulo} id="titulo-recebimentos">
          Recebimentos
        </h2>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                <th scope="col">Tipo</th>
                <th scope="col">Valor</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Registrado
                </th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {venda.movimentos.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={5}>
                    Nenhum recebimento registrado.
                  </td>
                </tr>
              ) : (
                venda.movimentos.map((movimento) => (
                  <tr key={movimento.id}>
                    <td>{formatarDia(movimento.data)}</td>
                    <td>
                      {ROTULOS_DOS_TIPOS_DE_MOVIMENTO[movimento.tipo]}
                      {movimento.removidoEm ? (
                        <>
                          {' '}
                          <span className={`${ui.chip} ${ui.chipNeutro}`}>Removido</span>
                        </>
                      ) : null}
                    </td>
                    <td>
                      {movimento.tipo === 'estorno' ? '−' : ''}
                      {formatarReais(movimento.valorEmCentavos)}
                    </td>
                    <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                      {formatarMomento(movimento.registradoEm)} por {movimento.registradoPorNome}
                      {movimento.removidoEm
                        ? `; removido em ${formatarMomento(movimento.removidoEm)} por ${movimento.removidoPorNome ?? '—'}`
                        : ''}
                    </td>
                    <td>
                      {podeEditar && !cancelada && movimento.tipo === 'recebimento' && !movimento.removidoEm ? (
                        <RemoverRecebimento vendaId={venda.id} recebimentoId={movimento.id} />
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {podeEditar && venda.situacao === 'a_receber' ? (
          // A chave pelo saldo recria o formulário a cada pagamento: o valor sugerido passa a ser o novo saldo.
          <RegistroDeRecebimento
            key={venda.saldoEmCentavos}
            vendaId={venda.id}
            saldoEmCentavos={venda.saldoEmCentavos}
          />
        ) : null}
      </section>

      {podeEditar && !cancelada ? (
        <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-cancelar">
          <h2 className={ui.secaoTitulo} id="titulo-cancelar">
            Cancelar a venda
          </h2>
          <p className={ui.texto}>
            Venda não se edita. Para corrigir um item ou um valor, cancele com o motivo e use &quot;Registrar de
            novo&quot;: a venda nova vem preenchida e as duas ficam ligadas.
          </p>
          <CancelamentoDaVenda vendaId={venda.id} recebidoEmCentavos={venda.recebidoEmCentavos} />
        </section>
      ) : null}
    </>
  );
}
