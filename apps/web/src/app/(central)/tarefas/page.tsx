import {
  COLUNAS_ORDENAVEIS_DE_TAREFAS,
  ESTADOS_DA_TAREFA,
  formatarDia,
  PRIORIDADES_DA_TAREFA,
  ROTULOS_DAS_PRIORIDADES,
  ROTULOS_DOS_ESTADOS,
  type Pagina,
  type ResumoTarefas,
  type Tarefa,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChipDaPrioridade, ChipDoEstado, SeloVencida } from '../../../componentes/Tarefa';
import { CabecalhoOrdenavel, CamposDaOrdenacao } from '../../../componentes/CabecalhoOrdenavel';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { aplicarOrdenacao, lerOrdenacao } from '../../../lib/ordenacao';
import { exigirSessao } from '../../../lib/sessao';
import {
  chaveDoVinculo,
  enderecoDoVinculo,
  lerChaveDoVinculo,
  nomeDoResponsavel,
  nomeDoVinculo,
  nomesDosVinculos,
  pessoasDaUnidade,
  vinculosDas,
} from '../../../lib/referencias';

export const metadata: Metadata = { title: 'Tarefas' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const FILTROS_DE_ESTADO: readonly string[] = ['abertas', 'todas', ...ESTADOS_DA_TAREFA];
const FILTROS_DE_PRIORIDADE: readonly string[] = PRIORIDADES_DA_TAREFA;

/**
 * Tela 07 — Tarefas: central de prioridades. Por padrão mostra as abertas, com as vencidas no topo; a concluída
 * sai das pendentes e continua no filtro "Concluídas". Filtros em formulário GET (funcionam sem JavaScript).
 */
export default async function PaginaTarefas({ searchParams }: PageProps<'/tarefas'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ tarefa: ['ler'] })) notFound();

  const parametros = await searchParams;
  const busca = texto(parametros['busca']).slice(0, 100);
  const estado = FILTROS_DE_ESTADO.includes(texto(parametros['estado'])) ? texto(parametros['estado']) : 'abertas';
  const prioridade = FILTROS_DE_PRIORIDADE.includes(texto(parametros['prioridade']))
    ? texto(parametros['prioridade'])
    : '';
  const minhas = texto(parametros['responsavel']) === 'eu';
  const vencidas = texto(parametros['vencidas']) === 'true';
  const vinculo = lerChaveDoVinculo(texto(parametros['vinculo']));
  const pagina = Math.max(1, Number.parseInt(texto(parametros['pagina']), 10) || 1);
  const ordenacao = lerOrdenacao(parametros, COLUNAS_ORDENAVEIS_DE_TAREFAS, {
    ordenarPor: 'prazo',
    sentido: 'crescente',
  });

  const consulta = new URLSearchParams({ estado, pagina: String(pagina), tamanhoPagina: '20' });
  if (busca) consulta.set('busca', busca);
  if (prioridade) consulta.set('prioridade', prioridade);
  if (minhas) consulta.set('responsavel', 'eu');
  if (vencidas) consulta.set('vencidas', 'true');
  if (vinculo) {
    consulta.set('vinculoTipo', vinculo.tipo);
    consulta.set('vinculoId', vinculo.id);
  }
  aplicarOrdenacao(consulta, ordenacao);
  const [resultado, resumo, pessoas] = await Promise.all([
    buscarNaApi<Pagina<Tarefa>>(`/api/tarefas?${consulta.toString()}`),
    buscarNaApi<ResumoTarefas>('/api/tarefas/resumo'),
    pessoasDaUnidade(sessao),
  ]);
  const nomes = await nomesDosVinculos(sessao, [...vinculosDas(resultado.itens), ...(vinculo ? [vinculo] : [])]);

  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  // Os links levam os filtros da tela (não os nomes da API: vínculo vai como "tipo:id").
  const filtrosDaTela = new URLSearchParams({ estado });
  if (busca) filtrosDaTela.set('busca', busca);
  if (prioridade) filtrosDaTela.set('prioridade', prioridade);
  if (minhas) filtrosDaTela.set('responsavel', 'eu');
  if (vencidas) filtrosDaTela.set('vencidas', 'true');
  if (vinculo) filtrosDaTela.set('vinculo', chaveDoVinculo(vinculo));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams(filtrosDaTela);
    proxima.set('pagina', String(numero));
    aplicarOrdenacao(proxima, ordenacao);
    return `/tarefas?${proxima.toString()}`;
  };
  const filtrando = Boolean(busca || prioridade || minhas || vencidas || vinculo || estado !== 'abertas');

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Tarefas</h1>
          <p className={ui.subtitulo}>Central de prioridades: o que fazer, de quem é e até quando.</p>
        </div>
        {sessao.pode({ tarefa: ['criar'] }) ? (
          <Link
            className={ui.botao}
            href={vinculo ? `/tarefas/nova?vinculo=${encodeURIComponent(chaveDoVinculo(vinculo))}` : '/tarefas/nova'}
          >
            + Nova tarefa
          </Link>
        ) : null}
      </div>

      <div className={ui.grade}>
        <Link className={ui.cartao} href="/tarefas?vencidas=true">
          <div className={ui.indicadorRotulo}>Vencidas</div>
          <div className={ui.indicadorValor}>{resumo.vencidas}</div>
          <div className={ui.indicadorLegenda}>Prazo passou e a tarefa segue aberta</div>
        </Link>
        <div className={ui.cartao}>
          <div className={ui.indicadorRotulo}>Vencem hoje</div>
          <div className={ui.indicadorValor}>{resumo.vencemHoje}</div>
          <div className={ui.indicadorLegenda}>De {resumo.abertas} abertas</div>
        </div>
        <Link className={ui.cartao} href="/tarefas?estado=concluida">
          <div className={ui.indicadorRotulo}>Concluídas no mês</div>
          <div className={ui.indicadorValor}>{resumo.concluidasNoMes}</div>
          <div className={ui.indicadorLegenda}>Ficam no histórico (filtro &quot;Concluída&quot;)</div>
        </Link>
      </div>

      {vinculo ? (
        <div className={ui.alertaInfo} role="status">
          Tarefas de <Link href={enderecoDoVinculo(vinculo)}>{nomeDoVinculo(vinculo, nomes)}</Link>.{' '}
          <Link href="/tarefas">Ver todas as tarefas</Link>
        </div>
      ) : null}

      <form className={`${ui.filtros} ${ui.filtrosAmplos}`} method="get" role="search">
        {vinculo ? <input type="hidden" name="vinculo" value={chaveDoVinculo(vinculo)} /> : null}
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="busca">
            Buscar tarefa
          </label>
          <input
            className={ui.entrada}
            id="busca"
            name="busca"
            placeholder="Título ou descrição"
            defaultValue={busca}
            maxLength={100}
          />
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="estado">
            Estado
          </label>
          <select className={ui.entrada} id="estado" name="estado" defaultValue={estado}>
            <option value="abertas">Abertas</option>
            {ESTADOS_DA_TAREFA.map((valor) => (
              <option key={valor} value={valor}>
                {ROTULOS_DOS_ESTADOS[valor]}
              </option>
            ))}
            <option value="todas">Todas</option>
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="prioridade">
            Prioridade
          </label>
          <select className={ui.entrada} id="prioridade" name="prioridade" defaultValue={prioridade}>
            <option value="">Todas</option>
            {PRIORIDADES_DA_TAREFA.map((valor) => (
              <option key={valor} value={valor}>
                {ROTULOS_DAS_PRIORIDADES[valor]}
              </option>
            ))}
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="responsavel">
            Responsável
          </label>
          <select className={ui.entrada} id="responsavel" name="responsavel" defaultValue={minhas ? 'eu' : ''}>
            <option value="">Todas as pessoas</option>
            <option value="eu">Só as minhas</option>
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="vencidas">
            Prazo
          </label>
          <select className={ui.entrada} id="vencidas" name="vencidas" defaultValue={vencidas ? 'true' : ''}>
            <option value="">Todos</option>
            <option value="true">Só vencidas</option>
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
                rotulo="Tarefa"
                coluna="titulo"
                caminho="/tarefas"
                consulta={filtrosDaTela}
                ordenacao={ordenacao}
              />
              <CabecalhoOrdenavel
                rotulo="Prazo"
                coluna="prazo"
                caminho="/tarefas"
                consulta={filtrosDaTela}
                ordenacao={ordenacao}
              />
              <th scope="col" className={ui.colunaOpcional}>
                Estado
              </th>
              <CabecalhoOrdenavel
                rotulo="Prioridade"
                coluna="prioridade"
                caminho="/tarefas"
                consulta={filtrosDaTela}
                ordenacao={ordenacao}
                className={ui.colunaOpcional}
              />
              <th scope="col" className={ui.colunaOpcional}>
                Responsável
              </th>
              <th scope="col" className={ui.colunaOpcional}>
                Vínculo
              </th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={7}>
                  {filtrando ? 'Nenhuma tarefa encontrada com esses filtros.' : 'Nenhuma tarefa aberta.'}
                </td>
              </tr>
            ) : (
              resultado.itens.map((tarefa) => (
                <tr key={tarefa.id}>
                  <td className={ui.textoLivre}>
                    {tarefa.titulo}
                    {tarefa.vencida ? (
                      <>
                        {' '}
                        <SeloVencida />
                      </>
                    ) : null}
                  </td>
                  <td>{formatarDia(tarefa.prazo)}</td>
                  <td className={ui.colunaOpcional}>
                    <ChipDoEstado estado={tarefa.estado} />
                  </td>
                  <td className={ui.colunaOpcional}>
                    <ChipDaPrioridade prioridade={tarefa.prioridade} />
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                    {nomeDoResponsavel(tarefa.responsavelId, pessoas)}
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                    {tarefa.vinculo ? (
                      <Link href={enderecoDoVinculo(tarefa.vinculo)}>{nomeDoVinculo(tarefa.vinculo, nomes)}</Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/tarefas/${tarefa.id}`}>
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
          {resultado.total} {resultado.total === 1 ? 'tarefa' : 'tarefas'} · página {resultado.pagina} de{' '}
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
