import {
  formatarDia,
  ROTULOS_DAS_ETAPAS_DA_REATIVACAO,
  ROTULOS_DOS_CANAIS,
  ROTULOS_DOS_RESULTADOS_DA_REATIVACAO,
  type AcompanhamentoDeReativacao,
  type InteracaoDeReativacao,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SeloAtrasado } from '../../../../componentes/EtapaDoPotencial';
import { EtapaDoAcompanhamento, SituacaoDoAcompanhamento } from '../../../../componentes/Reativacao';
import { TarefasVinculadas } from '../../../../componentes/TarefasVinculadas';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { formatarMomento } from '../../../../lib/reativacao';
import { exigirSessao } from '../../../../lib/sessao';
import { EncerrarAcompanhamento } from './EncerrarAcompanhamento';
import { FormularioContatoDeReativacao } from './FormularioContatoDeReativacao';
import { FormularioPlano } from './FormularioPlano';

export const metadata: Metadata = { title: 'Acompanhamento de reativação' };

function descreverContato(interacao: InteracaoDeReativacao): string {
  const partes = [interacao.resposta];
  if (interacao.etapaNova) partes.push(`Etapa: ${ROTULOS_DAS_ETAPAS_DA_REATIVACAO[interacao.etapaNova]}`);
  if (interacao.proximaAcao) partes.push(`Próxima ação: ${interacao.proximaAcao}`);
  if (interacao.proximoContatoEm) partes.push(`Retorno: ${formatarDia(interacao.proximoContatoEm)}`);
  return partes.filter(Boolean).join(' · ') || '—';
}

/** Acompanhamento (plano de ação) de uma consultora: contatos, plano, tarefas e o desfecho. */
export default async function PaginaAcompanhamento({ params }: PageProps<'/reativacao/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ reativacao: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para acompanhamento de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const acompanhamento = await buscarNaApiOuNulo<AcompanhamentoDeReativacao>(`/api/reativacao/acompanhamentos/${id}`);
  if (!acompanhamento) notFound();
  const interacoes = await buscarNaApi<InteracaoDeReativacao[]>(`/api/reativacao/acompanhamentos/${id}/interacoes`);

  const { consultora } = acompanhamento;
  const podeEditar = acompanhamento.situacao === 'em_andamento' && sessao.pode({ reativacao: ['editar'] });
  const podeAbrirCadastro = sessao.pode({ consultora: ['ler'] });

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{consultora.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/reativacao">Reativação</Link> / <SituacaoDoAcompanhamento situacao={acompanhamento.situacao} />{' '}
            <EtapaDoAcompanhamento etapa={acompanhamento.etapa} />
            {acompanhamento.retornoAtrasado ? (
              <>
                {' '}
                <SeloAtrasado />
              </>
            ) : null}
          </p>
        </div>
        {podeAbrirCadastro ? (
          <Link className={ui.botaoSecundario} href={`/consultoras/${consultora.id}`}>
            Abrir o cadastro
          </Link>
        ) : null}
      </div>

      {acompanhamento.situacao === 'reativada' ? (
        <div className={ui.alertaSucesso} role="status">
          Reativação confirmada em {formatarMomento(acompanhamento.reativadaEm)}, quando o status oficial passou para{' '}
          {acompanhamento.statusConfirmado}. Este acompanhamento agora é histórico.
        </div>
      ) : null}
      {acompanhamento.situacao === 'encerrada' ? (
        <div className={ui.alertaInfo} role="status">
          Encerrado sem reativação em {formatarMomento(acompanhamento.encerradaEm)}:{' '}
          {acompanhamento.motivoDoEncerramento}
        </div>
      ) : null}
      {consultora.arquivada ? (
        <div className={ui.alertaInfo} role="status">
          O cadastro desta consultora está arquivado.
        </div>
      ) : null}

      {podeEditar ? (
        <section className={ui.cartao} aria-labelledby="titulo-contato">
          <h2 className={ui.secaoTitulo} id="titulo-contato">
            Registrar contato
          </h2>
          <p className={ui.texto}>
            Um &quot;pedido confirmado&quot; fica no histórico, mas não reativa ninguém: a reativação é confirmada
            quando o status oficial no cadastro muda para um dos status ativos da configuração.
          </p>
          <FormularioContatoDeReativacao acompanhamentoId={acompanhamento.id} etapaAtual={acompanhamento.etapa} />
        </section>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-plano">
        <h2 className={ui.secaoTitulo} id="titulo-plano">
          Plano de ação
        </h2>
        {podeEditar ? (
          <FormularioPlano acompanhamento={acompanhamento} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Etapa</dt>
              <dd>{ROTULOS_DAS_ETAPAS_DA_REATIVACAO[acompanhamento.etapa]}</dd>
            </div>
            <div>
              <dt>Iniciado em</dt>
              <dd>{formatarMomento(acompanhamento.iniciadoEm)}</dd>
            </div>
            <div>
              <dt>Último contato</dt>
              <dd>{formatarDia(acompanhamento.ultimoContatoEm)}</dd>
            </div>
            <div>
              <dt>Observações</dt>
              <dd>{acompanhamento.observacoes ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>

      <TarefasVinculadas sessao={sessao} vinculo={{ tipo: 'consultora', id: consultora.id }} />

      <section className={ui.cartao} aria-labelledby="titulo-historico">
        <h2 className={ui.secaoTitulo} id="titulo-historico">
          Histórico de contatos
        </h2>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                <th scope="col">Canal</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Resultado
                </th>
                <th scope="col">O que aconteceu</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Quem registrou
                </th>
              </tr>
            </thead>
            <tbody>
              {interacoes.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={5}>
                    Nenhum contato registrado ainda.
                  </td>
                </tr>
              ) : (
                interacoes.map((interacao) => (
                  <tr key={interacao.id}>
                    <td>{formatarDia(interacao.ocorridoEm)}</td>
                    <td>{ROTULOS_DOS_CANAIS[interacao.canal]}</td>
                    <td className={ui.colunaOpcional}>
                      {interacao.resultado ? ROTULOS_DOS_RESULTADOS_DA_REATIVACAO[interacao.resultado] : '—'}
                    </td>
                    <td className={ui.textoLivre}>{descreverContato(interacao)}</td>
                    <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{interacao.registradaPor?.nome ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {podeEditar ? (
        <section className={ui.cartao} aria-labelledby="titulo-encerrar">
          <h2 className={ui.secaoTitulo} id="titulo-encerrar">
            Encerrar sem reativação
          </h2>
          <p className={ui.texto}>
            Use quando a consultora não vai voltar agora. O acompanhamento vira histórico, com o motivo, e uma nova
            tentativa abre outro.
          </p>
          <EncerrarAcompanhamento acompanhamentoId={acompanhamento.id} />
        </section>
      ) : null}
    </>
  );
}
