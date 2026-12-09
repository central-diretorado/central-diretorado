/**
 * Trilha individual no perfil da consultora (PDF: "perfil ligado a treinamentos, tarefas, agenda e plano"): o plano em
 * andamento, com o progresso e o prazo, ou o atalho para criar um. Componente de servidor. Os planos são de outro
 * serviço (desenvolvimento): se ele cair, só esta seção mostra o aviso e o perfil abre.
 */
import { formatarDia, hojeNoFuso, type PlanoIndividual } from '@central/contratos';
import Link from 'next/link';
import { buscarNaApiSeDisponivel } from '../lib/api-servidor';
import type { SessaoDaCentral } from '../lib/sessao';
import { prazoVencido, textoDoProgresso } from '../lib/trilhas';
import ui from './ui.module.css';

export async function TrilhaDaConsultora({
  sessao,
  consultoraId,
  arquivada,
}: {
  sessao: SessaoDaCentral;
  consultoraId: string;
  arquivada: boolean;
}) {
  if (!sessao.pode({ trilha: ['ler'] })) return null;
  const planos = await buscarNaApiSeDisponivel<PlanoIndividual[]>(`/api/trilhas/planos?consultoraId=${consultoraId}`);
  const plano = planos?.[0];
  // Consultora arquivada fica só para consulta: o plano novo é para quem está na equipe.
  const podeCriar = sessao.pode({ trilha: ['criar'] }) && !arquivada;

  return (
    <section className={ui.cartao} aria-labelledby="titulo-trilha">
      <h2 className={ui.secaoTitulo} id="titulo-trilha">
        Trilha individual
      </h2>
      {planos === null ? (
        <p className={ui.texto}>Não foi possível carregar a trilha agora. Tente de novo em instantes.</p>
      ) : plano ? (
        <>
          <dl className={ui.definicoes}>
            <div>
              <dt>Trilha</dt>
              <dd>{plano.nomeDaTrilha}</dd>
            </div>
            <div>
              <dt>Objetivo</dt>
              <dd className={ui.textoLivre}>{plano.objetivo ?? '—'}</dd>
            </div>
            <div>
              <dt>Progresso</dt>
              <dd>{textoDoProgresso(plano)}</dd>
            </div>
            <div>
              <dt>Prazo</dt>
              <dd>
                {formatarDia(plano.prazo)}
                {prazoVencido(plano, hojeNoFuso()) ? (
                  <>
                    {' '}
                    <span className={`${ui.chip} ${ui.chipAlerta}`}>Vencido</span>
                  </>
                ) : null}
              </dd>
            </div>
          </dl>
          <p className={ui.texto}>
            <Link className={ui.linkDeAcao} href={`/trilhas/planos/${plano.id}`}>
              Abrir o plano
            </Link>
          </p>
        </>
      ) : (
        <p className={ui.texto}>
          Sem plano em andamento.{' '}
          {podeCriar ? <Link href={`/trilhas/planos/novo?consultoraId=${consultoraId}`}>Criar um plano</Link> : null}
        </p>
      )}
    </section>
  );
}
