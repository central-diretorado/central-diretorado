import {
  COLUNAS_ORDENAVEIS_DE_CLIENTES,
  aceitaOfertas,
  formatarTelefone,
  type Cliente,
  type Pagina,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../componentes/CabecalhoOrdenavel';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { aplicarOrdenacao, lerOrdenacao } from '../../../lib/ordenacao';
import { exigirSessao } from '../../../lib/sessao';

export const metadata: Metadata = { title: 'Clientes' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const SITUACOES: readonly string[] = ['ativas', 'arquivadas', 'todas'];

/** Tela 05 — Clientes da unidade (a ficha). Filtros em formulário GET (funcionam sem JavaScript). */
export default async function PaginaClientes({ searchParams }: PageProps<'/clientes'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ cliente: ['ler'] })) notFound();

  const parametros = await searchParams;
  const busca = texto(parametros['busca']).slice(0, 100);
  const situacao = SITUACOES.includes(texto(parametros['situacao'])) ? texto(parametros['situacao']) : 'ativas';
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DE_CLIENTES, {
    ordenarPor: 'nome',
    sentido: 'crescente',
  });

  const consulta = new URLSearchParams({ situacao, pagina: String(pagina), tamanhoPagina: '20' });
  if (busca) consulta.set('busca', busca);
  aplicarOrdenacao(consulta, ordenacao);
  const resultado = await buscarNaApi<Pagina<Cliente>>(`/api/clientes?${consulta.toString()}`);
  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(consulta);
    proxima.set('pagina', String(numero));
    proxima.delete('tamanhoPagina');
    return `/clientes?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Clientes</h1>
          <p className={ui.subtitulo}>Fichas das clientes da unidade, o consentimento de ofertas e as compras.</p>
        </div>
        <span className={ui.acoes}>
          {sessao.pode({ venda: ['ler'] }) ? (
            <Link className={ui.botaoSecundario} href="/vendas">
              Vendas
            </Link>
          ) : null}
          {sessao.pode({ cliente: ['configurar'] }) ? (
            <Link className={ui.botaoSecundario} href="/clientes/configuracao">
              Configurações
            </Link>
          ) : null}
          {sessao.pode({ cliente: ['criar'] }) ? (
            <Link className={ui.botao} href="/clientes/nova">
              + Cadastrar cliente
            </Link>
          ) : null}
        </span>
      </div>

      <form className={ui.filtros} method="get" role="search">
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="busca">
            Buscar cliente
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
          <label className={ui.rotulo} htmlFor="situacao">
            Situação
          </label>
          <select className={ui.entrada} id="situacao" name="situacao" defaultValue={situacao}>
            <option value="ativas">Ativas</option>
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
                rotulo="Cliente"
                coluna="nome"
                caminho="/clientes"
                consulta={consulta}
                ordenacao={ordenacao}
              />
              <th scope="col" className={ui.colunaOpcional}>
                Contato
              </th>
              <th scope="col">Ofertas</th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={4}>
                  {busca || situacao !== 'ativas'
                    ? 'Nenhuma cliente encontrada com esses filtros.'
                    : 'Nenhuma cliente cadastrada.'}
                </td>
              </tr>
            ) : (
              resultado.itens.map((cliente) => (
                <tr key={cliente.id}>
                  <td className={ui.textoLivre}>
                    {cliente.nome}
                    {cliente.arquivadaEm ? (
                      <>
                        {' '}
                        <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivada</span>
                      </>
                    ) : null}
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                    {[cliente.telefone ? formatarTelefone(cliente.telefone) : null, cliente.email]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </td>
                  <td>
                    {aceitaOfertas(cliente) ? (
                      <span className={`${ui.chip} ${ui.chipSucesso}`}>Aceita</span>
                    ) : (
                      <span className={`${ui.chip} ${ui.chipNeutro}`}>Não aceita</span>
                    )}
                  </td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/clientes/${cliente.id}`}>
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
          {resultado.total} {resultado.total === 1 ? 'cliente' : 'clientes'} · página {resultado.pagina} de{' '}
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
