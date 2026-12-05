/**
 * Seção "Reativação" no perfil da consultora (PDF: "perfil ligado a ... plano"): os acompanhamentos dela, o em
 * andamento e os anteriores, e o botão para abrir um quando ela está na base. É do mesmo serviço do perfil
 * (equipe), então lê com buscarNaApi.
 */
import type { AcompanhamentoDeReativacao, ConfiguracaoDaReativacao, Pagina } from '@central/contratos';
import Link from 'next/link';
import { buscarNaApi } from '../lib/api-servidor';
import { formatarMomento } from '../lib/reativacao';
import type { SessaoDaCentral } from '../lib/sessao';
import { IniciarReativacao } from './IniciarReativacao';
import { EtapaDoAcompanhamento, SituacaoDoAcompanhamento } from './Reativacao';
import ui from './ui.module.css';

function desfecho(acompanhamento: AcompanhamentoDeReativacao): string {
  if (acompanhamento.situacao === 'reativada') {
    return `Reativada em ${formatarMomento(acompanhamento.reativadaEm)} (${acompanhamento.statusConfirmado ?? '—'})`;
  }
  if (acompanhamento.situacao === 'encerrada') {
    return `Encerrada em ${formatarMomento(acompanhamento.encerradaEm)}: ${acompanhamento.motivoDoEncerramento ?? ''}`;
  }
  return acompanhamento.proximaAcao ?? '—';
}

export async function ReativacaoDaConsultora({
  sessao,
  consultora,
}: {
  sessao: SessaoDaCentral;
  consultora: { id: string; statusOficial: string | null; arquivada: boolean };
}) {
  if (!sessao.pode({ reativacao: ['ler'] })) return null;
  const consulta = new URLSearchParams({ situacao: 'todas', consultoraId: consultora.id, tamanhoPagina: '20' });
  const [acompanhamentos, configuracao] = await Promise.all([
    buscarNaApi<Pagina<AcompanhamentoDeReativacao>>(`/api/reativacao/acompanhamentos?${consulta.toString()}`),
    buscarNaApi<ConfiguracaoDaReativacao>('/api/reativacao/configuracao'),
  ]);
  const emAndamento = acompanhamentos.itens.some((item) => item.situacao === 'em_andamento');
  const naBase =
    !consultora.arquivada &&
    consultora.statusOficial !== null &&
    configuracao.statusElegiveis.includes(consultora.statusOficial);

  return (
    <section className={ui.cartao} aria-labelledby="titulo-reativacao">
      <h2 className={ui.secaoTitulo} id="titulo-reativacao">
        Reativação
      </h2>
      {acompanhamentos.itens.length === 0 ? (
        <p className={ui.texto}>Nenhum acompanhamento de reativação.</p>
      ) : (
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Situação</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Etapa
                </th>
                <th scope="col">Iniciado em</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Desfecho ou próxima ação
                </th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {acompanhamentos.itens.map((acompanhamento) => (
                <tr key={acompanhamento.id}>
                  <td>
                    <SituacaoDoAcompanhamento situacao={acompanhamento.situacao} />
                  </td>
                  <td className={ui.colunaOpcional}>
                    <EtapaDoAcompanhamento etapa={acompanhamento.etapa} />
                  </td>
                  <td>{formatarMomento(acompanhamento.iniciadoEm)}</td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{desfecho(acompanhamento)}</td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/reativacao/${acompanhamento.id}`}>
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!emAndamento ? (
        naBase ? (
          sessao.pode({ reativacao: ['editar'] }) ? (
            <div className={ui.acoes}>
              <IniciarReativacao consultoraId={consultora.id} />
            </div>
          ) : null
        ) : (
          <p className={ui.ajuda}>
            {configuracao.configurada
              ? 'Fora da base de reativação: o status oficial atual não está entre os configurados.'
              : 'A base de reativação ainda não foi configurada.'}
          </p>
        )
      ) : null}
    </section>
  );
}
