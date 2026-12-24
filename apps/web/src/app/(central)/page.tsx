import {
  formatarReais,
  hojeNoFuso,
  mesDoDia,
  METAS_PROVISORIAS_DO_FUNIL,
  STATUS_ATIVOS,
  type MesDeMetas,
  type ResumoConsultoras,
  type ResumoDasVendas,
  type ResumoDosCursos,
  type ResumoPotenciais,
  type ResumoTarefas,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusOficial } from '../../componentes/StatusOficial';
import ui from '../../componentes/ui.module.css';
import { buscarNaApiSeDisponivel } from '../../lib/api-servidor';
import { formatarNumero } from '../../lib/metas';
import { foraDoAr, temDados } from '../../lib/painel';
import { exigirSessao } from '../../lib/sessao';
import { contarComStatus, FILTRO_DAS_ATIVAS } from '../../lib/status-oficial';

export const metadata: Metadata = { title: 'Painel' };

/**
 * Tela 01 — Painel. Mostra só o que já existe de verdade: consultoras (com ativas e A3), funil de potenciais,
 * tarefas, cursos concluídos, os pontos e metas do mês e as vendas em reais. Cada cartão abre a lista já filtrada (critério do PDF).
 */
export default async function PaginaPainel() {
  const sessao = await exigirSessao();
  const podeVerEquipe = sessao.pode({ consultora: ['ler'] });
  // Cada resumo vem de um serviço: consultoras e funil da equipe, tarefas da execução, cursos e metas do
  // desenvolvimento. Se um deles cair, o painel abre com um aviso no lugar dos cartões dele (`null`), e o resto
  // continua (ADR 0021); `undefined` quer dizer sem permissão, e aí não aparece nada. Os três estados viram o
  // `temDados` e o `foraDoAr` de lib/painel.ts, que são onde eles estão testados. Lidos na hora: concluir uma
  // tarefa já muda o painel na próxima visita (critério da tela 07). As vendas também (ADR 0031: sem evento).
  const [resumo, funil, tarefas, cursos, metas, vendas] = await Promise.all([
    podeVerEquipe ? buscarNaApiSeDisponivel<ResumoConsultoras>('/api/consultoras/resumo') : undefined,
    sessao.pode({ potencial: ['ler'] })
      ? buscarNaApiSeDisponivel<ResumoPotenciais>('/api/potenciais/resumo')
      : undefined,
    sessao.pode({ tarefa: ['ler'] }) ? buscarNaApiSeDisponivel<ResumoTarefas>('/api/tarefas/resumo') : undefined,
    sessao.pode({ curso: ['ler'] }) ? buscarNaApiSeDisponivel<ResumoDosCursos>('/api/cursos/resumo') : undefined,
    sessao.pode({ meta: ['ler'] })
      ? buscarNaApiSeDisponivel<MesDeMetas>(`/api/metas/${mesDoDia(hojeNoFuso())}`)
      : undefined,
    sessao.pode({ venda: ['ler'] })
      ? buscarNaApiSeDisponivel<ResumoDasVendas>(`/api/vendas/resumo?mes=${mesDoDia(hojeNoFuso())}`)
      : undefined,
  ]);
  const semStatus = resumo?.porStatus.find((linha) => linha.status === null)?.quantidade ?? 0;
  // Ativas = A1 + A2 + A3, pelo status oficial do cadastro (regra confirmada pela diretora em 05/12/2026).
  const ativas = resumo ? contarComStatus(resumo.porStatus, STATUS_ATIVOS) : 0;
  const emA3 = resumo ? contarComStatus(resumo.porStatus, ['A3']) : 0;
  // A meta de inícios gravada nas Metas vale no lugar da meta interna provisória do PDF.
  const metaDeInicios = metas?.metaInicios ?? null;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Painel</h1>
          <p className={ui.subtitulo}>Resumo da unidade {sessao.unidade.nome}.</p>
        </div>
      </div>

      {temDados(funil) ? (
        <div className={ui.grade}>
          <Link className={ui.cartao} href="/potenciais">
            <div className={ui.indicadorRotulo}>Inícios no mês</div>
            <div className={ui.indicadorValor}>
              {funil.iniciosNoMes} / {metaDeInicios ?? METAS_PROVISORIAS_DO_FUNIL.iniciosPorMes}
            </div>
            <div className={ui.indicadorLegenda}>
              {metaDeInicios === null ? 'Meta interna do mês (provisória)' : 'Meta do mês, definida em Metas'}
            </div>
          </Link>
          <Link className={ui.cartao} href="/potenciais">
            <div className={ui.indicadorRotulo}>Contatos hoje</div>
            <div className={ui.indicadorValor}>
              {funil.contatosHoje} / {METAS_PROVISORIAS_DO_FUNIL.contatosPorDia}
            </div>
            <div className={ui.indicadorLegenda}>Potenciais abordados (mínimo diário)</div>
          </Link>
          <Link className={ui.cartao} href="/potenciais?atrasados=true">
            <div className={ui.indicadorRotulo}>Retornos atrasados</div>
            <div className={ui.indicadorValor}>{funil.retornosAtrasados}</div>
            <div className={ui.indicadorLegenda}>Potenciais com contato vencido</div>
          </Link>
        </div>
      ) : foraDoAr(funil) ? (
        <div className={ui.alertaInfo} role="status">
          Os indicadores do funil de potenciais estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : null}

      {temDados(tarefas) ? (
        <div className={ui.grade}>
          <Link className={ui.cartao} href="/tarefas?vencidas=true">
            <div className={ui.indicadorRotulo}>Tarefas vencidas</div>
            <div className={ui.indicadorValor}>{tarefas.vencidas}</div>
            <div className={ui.indicadorLegenda}>Prazo passou e a tarefa segue aberta</div>
          </Link>
          <Link className={ui.cartao} href="/tarefas">
            <div className={ui.indicadorRotulo}>Tarefas que vencem hoje</div>
            <div className={ui.indicadorValor}>{tarefas.vencemHoje}</div>
            <div className={ui.indicadorLegenda}>De {tarefas.abertas} abertas</div>
          </Link>
          <Link className={ui.cartao} href="/tarefas?estado=concluida">
            <div className={ui.indicadorRotulo}>Tarefas concluídas no mês</div>
            <div className={ui.indicadorValor}>{tarefas.concluidasNoMes}</div>
            <div className={ui.indicadorLegenda}>Com resultado registrado</div>
          </Link>
        </div>
      ) : foraDoAr(tarefas) ? (
        <div className={ui.alertaInfo} role="status">
          Os indicadores de tarefas estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : null}

      {temDados(metas) ? (
        <div className={ui.grade}>
          <Link className={ui.cartao} href="/metas">
            <div className={ui.indicadorRotulo}>Pontos do mês</div>
            <div className={ui.indicadorValor}>
              {formatarNumero(metas.pontos)}
              {metas.metaPontos === null ? null : ` / ${formatarNumero(metas.metaPontos)}`}
            </div>
            <div className={ui.indicadorLegenda}>
              {metas.pontos === null ? 'Ainda não informados' : 'Digitados do relatório oficial'}
            </div>
          </Link>
        </div>
      ) : foraDoAr(metas) ? (
        <div className={ui.alertaInfo} role="status">
          Os pontos e as metas do mês estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : null}

      {temDados(vendas) ? (
        <div className={ui.grade}>
          <Link className={ui.cartao} href="/vendas">
            <div className={ui.indicadorRotulo}>Vendas do mês (R$)</div>
            <div className={ui.indicadorValor}>{formatarReais(vendas.vendidoEmCentavos)}</div>
            <div className={ui.indicadorLegenda}>
              {vendas.quantidadeDeVendas} {vendas.quantidadeDeVendas === 1 ? 'venda' : 'vendas'}, sem as canceladas. Não
              são os pontos.
            </div>
          </Link>
          <Link className={ui.cartao} href="/vendas?periodo=todos&situacao=a_receber">
            <div className={ui.indicadorRotulo}>A receber (R$)</div>
            <div className={ui.indicadorValor}>{formatarReais(vendas.aReceberEmCentavos)}</div>
            <div className={ui.indicadorLegenda}>Das vendas de todos os meses</div>
          </Link>
        </div>
      ) : foraDoAr(vendas) ? (
        <div className={ui.alertaInfo} role="status">
          Os indicadores de vendas estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : null}

      {temDados(cursos) ? (
        <div className={ui.grade}>
          <Link className={ui.cartao} href="/universidade">
            <div className={ui.indicadorRotulo}>Cursos concluídos no mês</div>
            <div className={ui.indicadorValor}>{cursos.concluidosNoMes}</div>
            <div className={ui.indicadorLegenda}>Universidade MK, pela data de conclusão</div>
          </Link>
        </div>
      ) : foraDoAr(cursos) ? (
        <div className={ui.alertaInfo} role="status">
          Os indicadores da Universidade MK estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : null}

      {temDados(resumo) ? (
        <>
          <div className={ui.grade}>
            <Link className={ui.cartao} href={`/consultoras?status=${FILTRO_DAS_ATIVAS}`}>
              <div className={ui.indicadorRotulo}>Ativas</div>
              <div className={ui.indicadorValor}>{ativas}</div>
              <div className={ui.indicadorLegenda}>A1 + A2 + A3, pelo status oficial do cadastro</div>
            </Link>
            <Link className={ui.cartao} href="/consultoras?status=A3">
              <div className={ui.indicadorRotulo}>Em A3</div>
              <div className={ui.indicadorValor}>{emA3}</div>
              <div className={ui.indicadorLegenda}>Dois meses depois do pedido</div>
            </Link>
            <Link className={ui.cartao} href="/consultoras">
              <div className={ui.indicadorRotulo}>Consultoras cadastradas</div>
              <div className={ui.indicadorValor}>{resumo.total}</div>
              <div className={ui.indicadorLegenda}>Sem contar arquivadas</div>
            </Link>
            <Link className={ui.cartao} href="/consultoras?status=A_CONFIRMAR">
              <div className={ui.indicadorRotulo}>Status a confirmar</div>
              <div className={ui.indicadorValor}>{semStatus}</div>
              <div className={ui.indicadorLegenda}>Sem status oficial registrado</div>
            </Link>
            <Link className={ui.cartao} href="/consultoras?situacao=arquivadas">
              <div className={ui.indicadorRotulo}>Arquivadas</div>
              <div className={ui.indicadorValor}>{resumo.arquivadas}</div>
              <div className={ui.indicadorLegenda}>Histórico preservado</div>
            </Link>
          </div>

          <section className={ui.cartao} aria-labelledby="titulo-status">
            <h2 className={ui.secaoTitulo} id="titulo-status">
              Consultoras por status oficial
            </h2>
            <div className={ui.envoltorioTabela}>
              <table className={ui.tabela}>
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Quantidade</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.porStatus.length === 0 ? (
                    <tr>
                      <td className={ui.vazio} colSpan={2}>
                        Nenhuma consultora cadastrada ainda. <Link href="/consultoras/nova">Cadastrar a primeira</Link>
                      </td>
                    </tr>
                  ) : (
                    resumo.porStatus.map((linha) => (
                      <tr key={linha.status ?? 'sem-status'}>
                        <td>
                          <Link
                            href={`/consultoras?${new URLSearchParams({ status: linha.status ?? 'A_CONFIRMAR' }).toString()}`}
                          >
                            <StatusOficial status={linha.status} />
                          </Link>
                        </td>
                        <td>{linha.quantidade}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : foraDoAr(resumo) ? (
        <div className={ui.alertaInfo} role="status">
          Os indicadores de consultoras estão indisponíveis no momento. Tente de novo em instantes.
        </div>
      ) : (
        <div className={ui.alertaInfo}>
          Boas-vindas! Seu acesso individual (trilha, cursos e agenda) chega com os próximos módulos.
        </div>
      )}

      <section className={ui.cartao} aria-labelledby="titulo-proximos">
        <h2 className={ui.secaoTitulo} id="titulo-proximos">
          Próximos indicadores
        </h2>
        <p className={ui.texto}>
          A evolução para Diretoria e Carro Rosa entra no painel quando os critérios forem confirmados no regulamento.
          Até lá, os marcos de carreira ficam em Metas, com o critério em texto e sem cálculo de elegibilidade.
        </p>
      </section>
    </>
  );
}
