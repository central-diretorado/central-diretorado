import {
  aceitaOfertas,
  formatarDia,
  formatarReais,
  formatarTelefone,
  ROTULOS_DAS_SITUACOES_DA_VENDA,
  ROTULOS_DAS_NECESSIDADES_DA_PELE,
  ROTULOS_DOS_CANAIS_DA_CLIENTE,
  ROTULOS_DOS_PRODUTOS_DE_INTERESSE,
  ROTULOS_DOS_TIPOS_DE_PELE,
  type Cliente,
  type ConfiguracaoDeClientes,
  type ConsentimentoDeOfertas,
  type Pagina,
  type Venda,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { situacaoDoConsentimento } from '../../../../lib/clientes';
import { exigirSessao } from '../../../../lib/sessao';
import { CHIP_DA_SITUACAO } from '../../../../lib/vendas';
import { ArquivarCliente, DesarquivarCliente } from '../AcoesDasClientes';
import { FormularioCliente } from '../FormularioCliente';
import { RegistroDoConsentimento } from './RegistroDoConsentimento';

export const metadata: Metadata = { title: 'Cliente' };

const formatoDeMomento = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const momento = (iso: string) => formatoDeMomento.format(new Date(iso));

function lista(valores: readonly string[], rotulos: Readonly<Record<string, string>>): string {
  return valores.map((valor) => rotulos[valor] ?? valor).join(', ') || '—';
}

/** Quantas compras a ficha mostra (as mais recentes). */
const COMPRAS_NA_FICHA = 10;

/** Tela 05 — Ficha da cliente: dados, consentimento de ofertas e o histórico dele, e as compras. */
export default async function PaginaCliente({ params }: PageProps<'/clientes/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ cliente: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para cliente de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const cliente = await buscarNaApiOuNulo<Cliente>(`/api/clientes/${id}`);
  if (!cliente) notFound();

  const arquivada = Boolean(cliente.arquivadaEm);
  const aceita = aceitaOfertas(cliente);
  const podeEditar = sessao.pode({ cliente: ['editar'] });
  // Quem aceita pode pedir para parar mesmo com a ficha arquivada; a concessão pede a ficha ativa.
  const podeRegistrar = podeEditar && (aceita || !arquivada);
  const [consentimentos, configuracao, compras] = await Promise.all([
    buscarNaApi<ConsentimentoDeOfertas[]>(`/api/clientes/${id}/consentimentos`),
    podeRegistrar && !aceita ? buscarNaApi<ConfiguracaoDeClientes>('/api/clientes/configuracao') : null,
    sessao.pode({ venda: ['ler'] })
      ? buscarNaApi<Pagina<Venda>>(`/api/vendas?clienteId=${id}&tamanhoPagina=${COMPRAS_NA_FICHA}`)
      : null,
  ]);
  const podeVender = !arquivada && sessao.pode({ venda: ['criar'] });
  const semNomeConfigurado = podeRegistrar && !aceita && !configuracao?.textoDoConsentimento;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{cliente.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/clientes">Clientes</Link> /{' '}
            {arquivada ? <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivada</span> : 'ficha'}
          </p>
        </div>
        <span className={ui.acoes}>
          {sessao.pode({ titular: ['ler'] }) ? (
            <Link className={ui.linkDeAcao} href={`/titulares/exportacao?clienteId=${cliente.id}`}>
              Exportar dados (LGPD)
            </Link>
          ) : null}
          {podeEditar ? (
            arquivada ? (
              <DesarquivarCliente clienteId={cliente.id} />
            ) : (
              <ArquivarCliente clienteId={cliente.id} />
            )
          ) : null}
        </span>
      </div>

      {arquivada ? (
        <div className={ui.alertaInfo} role="status">
          Ficha arquivada em {momento(cliente.arquivadaEm ?? '')}: somente leitura. Desarquive para alterar.
        </div>
      ) : null}

      <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-consentimento">
        <h2 className={ui.secaoTitulo} id="titulo-consentimento">
          Consentimento de ofertas
        </h2>
        <p className={ui.texto}>
          <strong>{situacaoDoConsentimento(cliente)}.</strong> Ofertas, promoções e lançamentos só vão para quem
          aceitou. O canal preferido não conta como aceite.
        </p>
        {aceita && cliente.consentimentoDeOfertas?.texto ? (
          <blockquote className={ui.alertaInfo}>{cliente.consentimentoDeOfertas.texto}</blockquote>
        ) : null}
        {semNomeConfigurado ? (
          <div className={ui.alertaInfo} role="status">
            Para registrar o consentimento, cadastre antes o nome que entra no texto.{' '}
            {sessao.pode({ cliente: ['configurar'] }) ? (
              <Link href="/clientes/configuracao">Abrir as configurações de clientes</Link>
            ) : (
              'Peça à diretora para cadastrá-lo nas configurações de clientes.'
            )}
          </div>
        ) : null}
        {podeRegistrar ? (
          <RegistroDoConsentimento
            clienteId={cliente.id}
            aceita={aceita}
            textoDoConsentimento={configuracao?.textoDoConsentimento ?? null}
          />
        ) : null}
        <h3 className={ui.rotulo}>Histórico</h3>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                <th scope="col">Situação</th>
                <th scope="col">Canal</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Registrado
                </th>
              </tr>
            </thead>
            <tbody>
              {consentimentos.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={4}>
                    Nenhum registro. Sem registro, a cliente não recebe ofertas.
                  </td>
                </tr>
              ) : (
                consentimentos.map((registro) => (
                  <tr key={registro.id}>
                    <td>{formatarDia(registro.data)}</td>
                    <td>{registro.consente ? 'Aceitou' : 'Pediu para parar'}</td>
                    <td>{ROTULOS_DOS_CANAIS_DA_CLIENTE[registro.canal]}</td>
                    <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                      {momento(registro.registradoEm)} por {registro.registradoPorNome}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {compras ? (
        <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-compras">
          <h2 className={ui.secaoTitulo} id="titulo-compras">
            Compras
          </h2>
          {podeVender ? (
            <div className={ui.acoes}>
              <Link className={ui.botao} href={`/vendas/nova?cliente=${cliente.id}`}>
                + Nova venda
              </Link>
            </div>
          ) : null}
          <div className={ui.envoltorioTabela}>
            <table className={ui.tabela}>
              <thead>
                <tr>
                  <th scope="col">Dia</th>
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
                {compras.itens.length === 0 ? (
                  <tr>
                    <td className={ui.vazio} colSpan={5}>
                      Nenhuma compra registrada.
                    </td>
                  </tr>
                ) : (
                  compras.itens.map((venda) => (
                    <tr key={venda.id}>
                      <td>{formatarDia(venda.data)}</td>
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
          {compras.total > compras.itens.length ? (
            <p className={ui.ajuda}>
              Mostrando as {compras.itens.length} compras mais recentes de {compras.total}.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {podeEditar && !arquivada ? (
          <FormularioCliente cliente={cliente} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Telefone</dt>
              <dd>{cliente.telefone ? formatarTelefone(cliente.telefone) : '—'}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{cliente.email ?? '—'}</dd>
            </div>
            <div>
              <dt>Tipo de pele</dt>
              <dd>{cliente.tipoDePele ? ROTULOS_DOS_TIPOS_DE_PELE[cliente.tipoDePele] : '—'}</dd>
            </div>
            <div>
              <dt>Necessidades da pele</dt>
              <dd>{lista(cliente.necessidades, ROTULOS_DAS_NECESSIDADES_DA_PELE)}</dd>
            </div>
            <div>
              <dt>Produtos de interesse</dt>
              <dd>{lista(cliente.interesses, ROTULOS_DOS_PRODUTOS_DE_INTERESSE)}</dd>
            </div>
            <div>
              <dt>Canal preferido</dt>
              <dd>{cliente.canalPreferido ? ROTULOS_DOS_CANAIS_DA_CLIENTE[cliente.canalPreferido] : '—'}</dd>
            </div>
          </dl>
        )}
        <p className={ui.ajuda}>
          18 anos ou mais: confirmado no cadastro em {momento(cliente.maioridadeConfirmadaEm)}.
        </p>
      </section>
    </>
  );
}
