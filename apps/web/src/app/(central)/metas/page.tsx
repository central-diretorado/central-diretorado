import {
  formatarDia,
  hojeNoFuso,
  INDICADORES_DE_META,
  mesDeMetasVazio,
  mesDoDia,
  ROTULOS_DOS_INDICADORES_DE_META,
  somarMeses,
  type Marco,
  type MesDeMetas,
  type ResumoConsultoras,
  type ResumoPotenciais,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiSeDisponivel } from '../../../lib/api-servidor';
import {
  formatarMes,
  formatarNumero,
  lerMesDaUrl,
  metaDe,
  numerosDoMomento,
  porcentagemDaMeta,
  realizadosDoMes,
  ROTULOS_DAS_FONTES,
} from '../../../lib/metas';
import { formatarMomento } from '../../../lib/reativacao';
import { exigirSessao } from '../../../lib/sessao';
import { ReabrirMes } from './AcoesDasMetas';
import { FechamentoDoMes } from './FechamentoDoMes';
import { FormularioDoMes } from './FormularioDoMes';

export const metadata: Metadata = { title: 'Metas' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

/** "realizado / meta", com traço onde não há número. */
function realizadoSobreMeta(realizado: number | null, meta: number | null): string {
  return meta === null ? formatarNumero(realizado) : `${formatarNumero(realizado)} / ${formatarNumero(meta)}`;
}

/**
 * Tela 11 — Metas: a meta e o realizado do mês, o fechamento, o histórico dos últimos 12 meses e os marcos de
 * carreira. O sistema não calcula elegibilidade oficial (critério de aceite do PDF): os critérios de carreira ainda
 * não foram confirmados no regulamento. Inícios, ativas e A3 do mês atual vêm da equipe, lidos na hora (ADR 0027).
 */
export default async function PaginaMetas({ searchParams }: PageProps<'/metas'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ meta: ['ler'] })) notFound();

  const atual = mesDoDia(hojeNoFuso());
  const mes = lerMesDaUrl(texto((await searchParams)['mes']), atual);
  const ehAtual = mes === atual;
  const futuro = mes > atual;

  // Os números de agora só fazem sentido no mês atual: o cadastro só tem o status de hoje. Vêm da equipe e, se ela
  // cair, a tela abre com um aviso no lugar deles (ADR 0021).
  const [dados, historico, marcos, consultoras, potenciais] = await Promise.all([
    buscarNaApi<MesDeMetas>(`/api/metas/${mes}`),
    buscarNaApi<MesDeMetas[]>(`/api/metas?de=${somarMeses(atual, -11)}&ate=${atual}`),
    buscarNaApi<Marco[]>('/api/metas/marcos?situacao=todos'),
    ehAtual && sessao.pode({ consultora: ['ler'] })
      ? buscarNaApiSeDisponivel<ResumoConsultoras>('/api/consultoras/resumo')
      : undefined,
    ehAtual && sessao.pode({ potencial: ['ler'] })
      ? buscarNaApiSeDisponivel<ResumoPotenciais>('/api/potenciais/resumo')
      : undefined,
  ]);
  const fechado = dados.fechadoEm !== null;
  const momento = ehAtual && !fechado ? numerosDoMomento(consultoras, potenciais) : null;
  const realizados = realizadosDoMes(dados, momento);
  const equipeForaDoAr = ehAtual && !fechado && (consultoras === null || potenciais === null);
  const podeEditar = sessao.pode({ meta: ['editar'] });

  const mesesDoHistorico = Array.from({ length: 12 }, (_, i) => somarMeses(atual, -i));
  const gravados = new Map(historico.map((linha) => [linha.mes, linha]));
  const marcosAtivos = marcos.filter((marco) => marco.arquivadoEm === null);
  const marcosArquivados = marcos.filter((marco) => marco.arquivadoEm !== null);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Metas</h1>
          <p className={ui.subtitulo}>Metas e realizado do mês, histórico e marcos de carreira.</p>
        </div>
      </div>

      <div className={ui.alertaInfo} role="note">
        Os critérios de carreira (qualificação, Diretoria, Carro Rosa) ainda não foram confirmados no regulamento: o
        sistema não calcula elegibilidade oficial. As metas são as que a unidade definir.
      </div>

      <nav className={ui.paginacao} aria-label="Mês">
        <Link className={ui.linkDeAcao} href={`/metas?mes=${somarMeses(mes, -1)}`}>
          ← {formatarMes(somarMeses(mes, -1))}
        </Link>
        <h2 className={ui.secaoTitulo}>
          {formatarMes(mes)}{' '}
          <span className={`${ui.chip} ${fechado ? ui.chipSucesso : ui.chipNeutro}`}>
            {fechado ? `Fechado em ${formatarMomento(dados.fechadoEm)}` : futuro ? 'Planejamento' : 'Aberto'}
          </span>
        </h2>
        <Link className={ui.linkDeAcao} href={`/metas?mes=${somarMeses(mes, 1)}`}>
          {formatarMes(somarMeses(mes, 1))} →
        </Link>
      </nav>
      {ehAtual ? null : (
        <p className={ui.ajuda}>
          <Link href="/metas">Voltar para o mês atual</Link>
        </p>
      )}

      <div className={ui.grade}>
        {INDICADORES_DE_META.map((indicador) => {
          const realizado = realizados[indicador];
          const meta = metaDe(dados, indicador);
          const porcentagem = porcentagemDaMeta(realizado.valor, meta);
          return (
            <div className={ui.cartao} key={indicador}>
              <div className={ui.indicadorRotulo}>{ROTULOS_DOS_INDICADORES_DE_META[indicador]}</div>
              <div className={ui.indicadorValor}>
                {futuro ? formatarNumero(meta) : realizadoSobreMeta(realizado.valor, meta)}
              </div>
              <div className={ui.indicadorLegenda}>
                {futuro
                  ? meta === null
                    ? 'Sem meta'
                    : 'Meta planejada'
                  : `${ROTULOS_DAS_FONTES[realizado.fonte]}${porcentagem === null ? '' : ` · ${porcentagem}% da meta`}`}
              </div>
            </div>
          );
        })}
      </div>

      {equipeForaDoAr ? (
        <div className={ui.alertaInfo} role="status">
          Os números de agora (inícios, ativas e A3) estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : null}
      {!ehAtual && !futuro && !fechado ? (
        <p className={ui.ajuda}>
          Mês passado sem fechamento: inícios, ativas e A3 só ficam guardados quando o mês é fechado.
        </p>
      ) : null}

      {fechado ? (
        <section className={ui.cartao} aria-labelledby="titulo-fechado">
          <h2 className={ui.secaoTitulo} id="titulo-fechado">
            Mês fechado
          </h2>
          <p className={ui.texto}>
            Os números do fechamento estão no histórico. Para alterar as metas ou os números, reabra o mês: o histórico
            de alterações guarda o que havia antes.
          </p>
          {dados.observacoes ? <p className={ui.textoLivre}>{dados.observacoes}</p> : null}
          {podeEditar ? <ReabrirMes mes={mes} /> : null}
        </section>
      ) : podeEditar ? (
        <>
          <section className={ui.cartao} aria-labelledby="titulo-metas">
            <h2 className={ui.secaoTitulo} id="titulo-metas">
              Metas do mês
            </h2>
            <FormularioDoMes key={`${mes}-${dados.atualizadoEm ?? 'vazio'}`} mes={dados} futuro={futuro} />
          </section>
          {futuro ? null : (
            <section className={ui.cartao} aria-labelledby="titulo-fechar">
              <h2 className={ui.secaoTitulo} id="titulo-fechar">
                Fechar o mês
              </h2>
              <FechamentoDoMes key={`${mes}-${dados.atualizadoEm ?? 'vazio'}`} mes={dados} momento={momento} />
            </section>
          )}
        </>
      ) : dados.observacoes ? (
        <p className={ui.textoLivre}>{dados.observacoes}</p>
      ) : null}

      <section aria-labelledby="titulo-historico">
        <h2 className={ui.secaoTitulo} id="titulo-historico">
          Últimos 12 meses
        </h2>
        <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Mês</th>
                {INDICADORES_DE_META.map((indicador) => (
                  <th scope="col" key={indicador}>
                    {ROTULOS_DOS_INDICADORES_DE_META[indicador]}
                  </th>
                ))}
                <th scope="col" className={ui.colunaOpcional}>
                  Situação
                </th>
              </tr>
            </thead>
            <tbody>
              {mesesDoHistorico.map((linha) => {
                const gravado = gravados.get(linha) ?? mesDeMetasVazio(linha);
                // Sem números de agora: no histórico, só o que foi gravado (pontos digitados e fechamento).
                const doMes = realizadosDoMes(gravado, null);
                return (
                  <tr key={linha}>
                    <td>
                      <Link href={`/metas?mes=${linha}`}>{formatarMes(linha)}</Link>
                    </td>
                    {INDICADORES_DE_META.map((indicador) => (
                      <td key={indicador}>{realizadoSobreMeta(doMes[indicador].valor, metaDe(gravado, indicador))}</td>
                    ))}
                    <td className={ui.colunaOpcional}>
                      {gravado.fechadoEm ? 'Fechado' : gravado.atualizadoEm ? 'Aberto' : 'Sem registro'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={ui.ajuda}>
          Cada célula mostra realizado / meta. Inícios, ativas e A3 aparecem depois do fechamento.
        </p>
      </section>

      <section aria-labelledby="titulo-marcos">
        <div className={ui.cabecalhoDaPagina}>
          <h2 className={ui.secaoTitulo} id="titulo-marcos">
            Marcos de carreira
          </h2>
          {podeEditar ? (
            <Link className={ui.botao} href="/metas/marcos/novo">
              + Novo marco
            </Link>
          ) : null}
        </div>
        <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Marco</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Critério
                </th>
                <th scope="col">Data-alvo</th>
                <th scope="col">Alcançado em</th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {marcosAtivos.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={5}>
                    Nenhum marco cadastrado. Cadastre os marcos da unidade (ex.: Qualificação, Diretoria, Carro Rosa)
                    com o critério do regulamento.
                  </td>
                </tr>
              ) : (
                marcosAtivos.map((marco) => (
                  <tr key={marco.id}>
                    <td className={ui.textoLivre}>{marco.nome}</td>
                    <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{marco.criterio ?? '—'}</td>
                    <td>{formatarDia(marco.dataAlvo)}</td>
                    <td>{marco.alcancadoEm ? formatarDia(marco.alcancadoEm) : 'Ainda não'}</td>
                    <td>
                      <Link className={ui.linkDeAcao} href={`/metas/marcos/${marco.id}`}>
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {marcosArquivados.length > 0 ? (
          <details>
            <summary>Arquivados ({marcosArquivados.length})</summary>
            <ul>
              {marcosArquivados.map((marco) => (
                <li key={marco.id}>
                  <Link href={`/metas/marcos/${marco.id}`}>{marco.nome}</Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </>
  );
}
