import {
  COLUNAS_ORDENAVEIS_DE_POTENCIAIS,
  formatarDia,
  ETAPAS_DO_POTENCIAL,
  METAS_PROVISORIAS_DO_FUNIL,
  ROTULOS_DAS_ETAPAS,
  type Pagina,
  type Potencial,
  type ResumoPotenciais,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EtapaDoPotencial, SeloAtrasado } from '../../../componentes/EtapaDoPotencial';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../componentes/CabecalhoOrdenavel';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { aplicarOrdenacao, lerOrdenacao } from '../../../lib/ordenacao';
import { exigirSessao } from '../../../lib/sessao';

export const metadata: Metadata = { title: 'Potenciais' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const FILTROS_DE_ETAPA: readonly string[] = ['em_andamento', 'todas', ...ETAPAS_DO_POTENCIAL];

/** Tela 03 — Potenciais: funil de novas consultoras. Filtros em formulário GET (funcionam sem JavaScript). */
export default async function PaginaPotenciais({ searchParams }: PageProps<'/potenciais'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ potencial: ['ler'] })) notFound();

  const parametros = await searchParams;
  const busca = texto(parametros['busca']).slice(0, 100);
  const etapa = FILTROS_DE_ETAPA.includes(texto(parametros['etapa'])) ? texto(parametros['etapa']) : 'em_andamento';
  const atrasados = texto(parametros['atrasados']) === 'true';
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DE_POTENCIAIS, {
    ordenarPor: 'proximoContatoEm',
    sentido: 'crescente',
  });

  const consulta = new URLSearchParams({ etapa, pagina: String(pagina), tamanhoPagina: '20' });
  if (busca) consulta.set('busca', busca);
  if (atrasados) consulta.set('atrasados', 'true');
  aplicarOrdenacao(consulta, ordenacao);
  const [resultado, resumo] = await Promise.all([
    buscarNaApi<Pagina<Potencial>>(`/api/potenciais?${consulta.toString()}`),
    buscarNaApi<ResumoPotenciais>('/api/potenciais/resumo'),
  ]);
  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(consulta);
    proxima.set('pagina', String(numero));
    proxima.delete('tamanhoPagina');
    return `/potenciais?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Potenciais</h1>
          <p className={ui.subtitulo}>Funil de novas consultoras e acompanhamento das abordagens.</p>
        </div>
        {sessao.pode({ potencial: ['criar'] }) ? (
          <Link className={ui.botao} href="/potenciais/novo">
            + Cadastrar potencial
          </Link>
        ) : null}
      </div>

      <div className={ui.grade}>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Contatos hoje</div>
          <div className={ui.indicadorValor}>
            {resumo.contatosHoje} / {METAS_PROVISORIAS_DO_FUNIL.contatosPorDia}
          </div>
          <div className={ui.indicadorLegenda}>Mínimo diário (meta interna)</div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Inícios no mês</div>
          <div className={ui.indicadorValor}>
            {resumo.iniciosNoMes} / {METAS_PROVISORIAS_DO_FUNIL.iniciosPorMes}
          </div>
          <div className={ui.indicadorLegenda}>Meta interna do mês</div>
        </div>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Retornos atrasados</div>
          <div className={ui.indicadorValor}>{resumo.retornosAtrasados}</div>
          <div className={ui.indicadorLegenda}>
            {resumo.retornosAtrasados > 0 ? (
              <Link href="/potenciais?atrasados=true">Ver quem está atrasado</Link>
            ) : (
              'Nenhum'
            )}
          </div>
        </div>
      </div>

      <form className={ui.filtros} method="get" role="search">
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="busca">
            Buscar potencial
          </label>
          <input
            className={ui.entrada}
            id="busca"
            name="busca"
            placeholder="Nome, telefone ou e-mail"
            defaultValue={busca}
            maxLength={100}
          />
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="etapa">
            Etapa
          </label>
          <select className={ui.entrada} id="etapa" name="etapa" defaultValue={etapa}>
            <option value="em_andamento">Em andamento</option>
            {ETAPAS_DO_POTENCIAL.map((valor) => (
              <option key={valor} value={valor}>
                {ROTULOS_DAS_ETAPAS[valor]}
              </option>
            ))}
            <option value="todas">Todas</option>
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
                rotulo="Potencial"
                coluna="nome"
                caminho="/potenciais"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Etapa"
                coluna="etapa"
                caminho="/potenciais"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <th scope="col" className={ui.colunaOpcional}>
                Próxima ação
              </th>
              <CabecalhoOrdenavel
                rotulo="Retorno"
                coluna="proximoContatoEm"
                caminho="/potenciais"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  {busca || atrasados || etapa !== 'em_andamento'
                    ? 'Nenhum potencial encontrado com esses filtros.'
                    : 'Nenhum potencial no funil.'}
                </td>
              </tr>
            ) : (
              resultado.itens.map((potencial) => (
                <tr key={potencial.id}>
                  <td className={ui.textoLivre}>
                    {potencial.nome}
                    {potencial.retornoAtrasado ? (
                      <>
                        {' '}
                        <SeloAtrasado />
                      </>
                    ) : null}
                  </td>
                  <td>
                    <EtapaDoPotencial etapa={potencial.etapa} />
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{potencial.proximaAcao ?? '—'}</td>
                  <td>{formatarDia(potencial.proximoContatoEm)}</td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/potenciais/${potencial.id}`}>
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
          {resultado.total} {resultado.total === 1 ? 'potencial' : 'potenciais'} · página {resultado.pagina} de{' '}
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
