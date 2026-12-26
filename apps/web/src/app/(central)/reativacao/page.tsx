import {
  COLUNAS_ORDENAVEIS_DA_BASE_DA_REATIVACAO,
  formatarDia,
  type AcompanhamentoDeReativacao,
  type ConfiguracaoDaReativacao,
  type ItemDaBaseDaReativacao,
  type Pagina,
  type ResumoDaReativacao,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SeloAtrasado } from '../../../componentes/EtapaDoPotencial';
import { IniciarReativacao } from '../../../componentes/IniciarReativacao';
import { EtapaDoAcompanhamento } from '../../../componentes/Reativacao';
import { StatusOficial } from '../../../componentes/StatusOficial';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../componentes/CabecalhoOrdenavel';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { formatarMomento } from '../../../lib/momento';
import { aplicarOrdenacao, lerOrdenacao } from '../../../lib/ordenacao';
import { exigirSessao } from '../../../lib/sessao';

export const metadata: Metadata = { title: 'Reativação' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const FILTROS_DE_ACOMPANHAMENTO: readonly string[] = ['todas', 'em_andamento', 'sem_acompanhamento'];

/**
 * Tela 04 — Reativação: a base elegível (status oficiais configurados pela unidade), o plano de ação de cada
 * consultora e as reativações confirmadas no mês. Filtros em formulário GET (funcionam sem JavaScript).
 */
export default async function PaginaReativacao({ searchParams }: PageProps<'/reativacao'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ reativacao: ['ler'] })) notFound();

  const parametros = await searchParams;
  const busca = texto(parametros['busca']).slice(0, 100);
  const acompanhamento = FILTROS_DE_ACOMPANHAMENTO.includes(texto(parametros['acompanhamento']))
    ? texto(parametros['acompanhamento'])
    : 'todas';
  const atrasados = texto(parametros['atrasados']) === 'true';
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DA_BASE_DA_REATIVACAO, {
    ordenarPor: 'proximoContatoEm',
    sentido: 'crescente',
  });

  const [configuracao, resumo] = await Promise.all([
    buscarNaApi<ConfiguracaoDaReativacao>('/api/reativacao/configuracao'),
    buscarNaApi<ResumoDaReativacao>('/api/reativacao/resumo'),
  ]);
  // Só um dos status configurados vai para a API (qualquer outro valor na URL é ignorado).
  const statusPedido = texto(parametros['status']).toUpperCase();
  const status = configuracao.statusElegiveis.includes(statusPedido) ? statusPedido : '';

  const consulta = new URLSearchParams({ acompanhamento, pagina: String(pagina), tamanhoPagina: '20' });
  if (busca) consulta.set('busca', busca);
  if (status) consulta.set('status', status);
  if (atrasados) consulta.set('atrasados', 'true');
  aplicarOrdenacao(consulta, ordenacao);
  const [base, reativadas] = await Promise.all([
    buscarNaApi<Pagina<ItemDaBaseDaReativacao>>(`/api/reativacao/base?${consulta.toString()}`),
    buscarNaApi<Pagina<AcompanhamentoDeReativacao>>(
      '/api/reativacao/acompanhamentos?reativadasNoMes=true&tamanhoPagina=20',
    ),
  ]);
  const totalDePaginas = Math.max(1, Math.ceil(base.total / base.tamanhoPagina));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(consulta);
    proxima.set('pagina', String(numero));
    proxima.delete('tamanhoPagina');
    return `/reativacao?${proxima.toString()}`;
  };
  const podeEditar = sessao.pode({ reativacao: ['editar'] });
  const comFiltro = Boolean(busca || status || atrasados || acompanhamento !== 'todas');

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Reativação</h1>
          <p className={ui.subtitulo}>Recuperação da base de consultoras inativas, com plano de ação.</p>
        </div>
        <Link className={ui.botaoSecundario} href="/reativacao/configuracao">
          {sessao.pode({ reativacao: ['configurar'] }) ? 'Configurar a base' : 'Ver a configuração'}
        </Link>
      </div>

      {!resumo.configurada ? (
        <div className={ui.alertaInfo} role="status">
          A base de reativação ainda não foi configurada: falta definir quais status oficiais colocam a consultora na
          base e quais confirmam a volta. Enquanto isso, a lista fica vazia e nenhuma reativação é confirmada.{' '}
          <Link href="/reativacao/configuracao">Abrir a configuração</Link>
        </div>
      ) : null}

      <div className={ui.grade}>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Base elegível</div>
          <div className={ui.indicadorValor}>{resumo.baseElegivel}</div>
          <div className={ui.indicadorLegenda}>
            {configuracao.statusElegiveis.length > 0
              ? `Status ${configuracao.statusElegiveis.join(', ')}`
              : 'Status a configurar'}
          </div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Em contato</div>
          <div className={ui.indicadorValor}>{resumo.emContato}</div>
          <div className={ui.indicadorLegenda}>
            {resumo.retornosAtrasados > 0 ? (
              <Link href="/reativacao?atrasados=true">{resumo.retornosAtrasados} com retorno atrasado</Link>
            ) : (
              'Plano de ação em andamento'
            )}
          </div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Reativadas</div>
          <div className={ui.indicadorValor}>{resumo.reativadasNoMes}</div>
          <div className={ui.indicadorLegenda}>No mês, confirmadas pelo status oficial</div>
        </div>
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
            <option value="">Todos da base</option>
            {configuracao.statusElegiveis.map((valor) => (
              <option key={valor} value={valor}>
                {valor}
              </option>
            ))}
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="acompanhamento">
            Acompanhamento
          </label>
          <select className={ui.entrada} id="acompanhamento" name="acompanhamento" defaultValue={acompanhamento}>
            <option value="todas">Todas</option>
            <option value="em_andamento">Em contato</option>
            <option value="sem_acompanhamento">Sem acompanhamento</option>
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="atrasados">
            Retorno
          </label>
          <select className={ui.entrada} id="atrasados" name="atrasados" defaultValue={atrasados ? 'true' : ''}>
            <option value="">Todos</option>
            <option value="true">Só atrasados</option>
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
                caminho="/reativacao"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Status"
                coluna="statusOficial"
                caminho="/reativacao"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Último contato"
                coluna="ultimoContatoEm"
                caminho="/reativacao"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Próxima ação"
                coluna="proximoContatoEm"
                caminho="/reativacao"
                consulta={consulta}
                ordenacao={ordenacao}
                className={ui.colunaOpcional}
              />
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {base.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  {!resumo.configurada
                    ? 'A base aparece aqui depois que a configuração for definida.'
                    : comFiltro
                      ? 'Nenhuma consultora encontrada com esses filtros.'
                      : 'Nenhuma consultora na base de reativação.'}
                </td>
              </tr>
            ) : (
              base.itens.map((item) => (
                <tr key={item.consultora.id}>
                  <td className={ui.textoLivre}>
                    {item.consultora.nome}
                    {item.consultora.codigoMk ? ` · ${item.consultora.codigoMk}` : ''}
                    {item.acompanhamento?.retornoAtrasado ? (
                      <>
                        {' '}
                        <SeloAtrasado />
                      </>
                    ) : null}
                  </td>
                  <td>
                    <StatusOficial status={item.consultora.statusOficial} />
                  </td>
                  <td>{item.ultimoContatoEm ? formatarDia(item.ultimoContatoEm) : 'Não registrado'}</td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                    {item.acompanhamento ? (
                      <>
                        <EtapaDoAcompanhamento etapa={item.acompanhamento.etapa} />{' '}
                        {item.acompanhamento.proximaAcao ?? ''}
                        {item.acompanhamento.proximoContatoEm
                          ? ` · ${formatarDia(item.acompanhamento.proximoContatoEm)}`
                          : ''}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {item.acompanhamento ? (
                      <Link className={ui.linkDeAcao} href={`/reativacao/${item.acompanhamento.id}`}>
                        Abrir
                      </Link>
                    ) : podeEditar ? (
                      <IniciarReativacao consultoraId={item.consultora.id} rotulo="Iniciar" />
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <nav className={ui.paginacao} aria-label="Paginação">
        <span>
          {base.total} {base.total === 1 ? 'consultora' : 'consultoras'} na base · página {base.pagina} de{' '}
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

      <section className={ui.cartao} aria-labelledby="titulo-reativadas">
        <h2 className={ui.secaoTitulo} id="titulo-reativadas">
          Reativadas no mês
        </h2>
        <p className={ui.texto}>
          Só entram aqui as reativações confirmadas pelo status oficial no cadastro, nunca só por uma conversa.
        </p>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Consultora</th>
                <th scope="col">Status que confirmou</th>
                <th scope="col">Confirmada em</th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {reativadas.itens.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={4}>
                    Nenhuma reativação confirmada neste mês.
                  </td>
                </tr>
              ) : (
                reativadas.itens.map((reativada) => (
                  <tr key={reativada.id}>
                    <td className={ui.textoLivre}>{reativada.consultora.nome}</td>
                    <td>
                      <StatusOficial status={reativada.statusConfirmado} />
                    </td>
                    <td>{formatarMomento(reativada.reativadaEm)}</td>
                    <td>
                      <Link className={ui.linkDeAcao} href={`/reativacao/${reativada.id}`}>
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
