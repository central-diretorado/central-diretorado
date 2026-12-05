import {
  SUGESTAO_DE_CONFIGURACAO_DA_REATIVACAO,
  type ConfiguracaoDaReativacao,
  type ResumoConsultoras,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusOficial } from '../../../../componentes/StatusOficial';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../../lib/api-servidor';
import { formatarMomento } from '../../../../lib/reativacao';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioConfiguracao } from './FormularioConfiguracao';

export const metadata: Metadata = { title: 'Configuração da reativação' };

/**
 * Quais status oficiais colocam a consultora na base e quais confirmam a reativação. A regra oficial ("APN" no
 * PDF) depende da diretora (docs/requisitos/pendencias.md): até lá, a unidade define aqui, e nada é presumido.
 */
export default async function PaginaConfiguracaoDaReativacao() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ reativacao: ['ler'] })) notFound();

  const [configuracao, resumoDaEquipe] = await Promise.all([
    buscarNaApi<ConfiguracaoDaReativacao>('/api/reativacao/configuracao'),
    sessao.pode({ consultora: ['ler'] }) ? buscarNaApi<ResumoConsultoras>('/api/consultoras/resumo') : null,
  ]);
  const statusEmUso = (resumoDaEquipe?.porStatus ?? []).flatMap((linha) =>
    linha.status ? [{ status: linha.status, quantidade: linha.quantidade }] : [],
  );
  const sugestao = SUGESTAO_DE_CONFIGURACAO_DA_REATIVACAO;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Configuração da reativação</h1>
          <p className={ui.subtitulo}>
            <Link href="/reativacao">Reativação</Link> / configuração
          </p>
        </div>
      </div>

      <section className={ui.cartao} aria-labelledby="titulo-regra">
        <h2 className={ui.secaoTitulo} id="titulo-regra">
          Como funciona
        </h2>
        <p className={ui.texto}>
          A regra oficial de quem entra na reativação (&quot;APN&quot; no projeto) e de quais status confirmam a volta
          ainda será confirmada com a diretora. Até lá, a unidade define as duas listas aqui. Nada é presumido: com as
          listas vazias, a base fica vazia e nenhuma reativação é confirmada.
        </p>
        <p className={ui.texto}>
          A reativação só é confirmada quando o status oficial da consultora muda para um dos status ativos, nunca só
          por uma conversa. Ao salvar, quem já estava em acompanhamento e com um status que passou a contar como ativo
          tem a reativação confirmada na hora.
        </p>
        <p className={ui.texto}>
          Sugestão do levantamento (material não oficial, a confirmar): {sugestao.statusElegiveis.join(', ')} entram na
          base; {sugestao.statusAtivos.join(', ')} confirmam a reativação.
        </p>
        {statusEmUso.length > 0 ? (
          <p className={ui.texto}>
            Status em uso na unidade agora:{' '}
            {statusEmUso.map((linha) => (
              <span key={linha.status}>
                <StatusOficial status={linha.status} /> {linha.quantidade}{' '}
              </span>
            ))}
          </p>
        ) : null}
      </section>

      <section className={ui.cartao} aria-labelledby="titulo-listas">
        <h2 className={ui.secaoTitulo} id="titulo-listas">
          Listas de status
        </h2>
        {sessao.pode({ reativacao: ['configurar'] }) ? (
          <FormularioConfiguracao configuracao={configuracao} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Entram na base</dt>
              <dd>{configuracao.statusElegiveis.join(', ') || 'Nenhum'}</dd>
            </div>
            <div>
              <dt>Confirmam a reativação</dt>
              <dd>{configuracao.statusAtivos.join(', ') || 'Nenhum'}</dd>
            </div>
          </dl>
        )}
        <p className={ui.ajuda}>
          {configuracao.atualizadoEm
            ? `Última alteração em ${formatarMomento(configuracao.atualizadoEm)}.`
            : 'Ainda não configurada nesta unidade.'}
        </p>
      </section>
    </>
  );
}
