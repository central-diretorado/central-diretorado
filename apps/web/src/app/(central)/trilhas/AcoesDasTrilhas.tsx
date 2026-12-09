'use client';

/**
 * Ações de uma chamada só nas Trilhas: arquivar e desarquivar trilha e plano, mover e remover etapa, e o registro
 * rápido "assistiu hoje" / "executou hoje".
 */
import { hojeNoFuso, type EtapaDoPlano } from '@central/contratos';
import { BotaoDeAcao } from '../../../componentes/BotaoDeAcao';
import { enviarParaApi } from '../../../lib/api-cliente';
import { registroComHoje } from '../../../lib/trilhas';

export function ArquivarTrilha({ trilhaId }: { trilhaId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Arquivar trilha"
      rotuloEnviando="Arquivando…"
      confirmacao="Arquivar esta trilha? Ela sai da lista e não gera planos novos. Os planos já criados continuam."
      executar={() => enviarParaApi('POST', `/api/trilhas/${trilhaId}/arquivar`)}
    />
  );
}

export function DesarquivarTrilha({ trilhaId }: { trilhaId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Desarquivar trilha"
      rotuloEnviando="Desarquivando…"
      executar={() => enviarParaApi('POST', `/api/trilhas/${trilhaId}/desarquivar`)}
    />
  );
}

export function ArquivarPlano({ planoId }: { planoId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Arquivar plano"
      rotuloEnviando="Arquivando…"
      confirmacao="Arquivar este plano? Ele sai do andamento, com tudo o que foi registrado, e a consultora pode começar outro."
      executar={() => enviarParaApi('POST', `/api/trilhas/planos/${planoId}/arquivar`)}
    />
  );
}

export function DesarquivarPlano({ planoId }: { planoId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Desarquivar plano"
      rotuloEnviando="Desarquivando…"
      executar={() => enviarParaApi('POST', `/api/trilhas/planos/${planoId}/desarquivar`)}
    />
  );
}

/** `enderecoDasEtapas`: `/api/trilhas/{id}/etapas` ou `/api/trilhas/planos/{id}/etapas`. */
export function MoverEtapa({
  enderecoDasEtapas,
  etapaId,
  posicao,
  rotulo,
}: {
  enderecoDasEtapas: string;
  etapaId: string;
  posicao: number;
  rotulo: 'Subir' | 'Descer';
}) {
  return (
    <BotaoDeAcao
      rotulo={rotulo}
      rotuloEnviando="Movendo…"
      executar={() => enviarParaApi('POST', `${enderecoDasEtapas}/${etapaId}/mover`, { posicao })}
    />
  );
}

export function RemoverEtapa({
  enderecoDasEtapas,
  etapaId,
  aviso,
}: {
  enderecoDasEtapas: string;
  etapaId: string;
  aviso: string;
}) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Remover"
      rotuloEnviando="Removendo…"
      confirmacao={aviso}
      executar={() => enviarParaApi('POST', `${enderecoDasEtapas}/${etapaId}/remover`)}
    />
  );
}

/** Marca hoje no campo pedido e mantém o resto do registro. */
export function MarcarHoje({
  planoId,
  etapa,
  campo,
}: {
  planoId: string;
  etapa: EtapaDoPlano;
  campo: 'assistidoEm' | 'executadoEm';
}) {
  return (
    <BotaoDeAcao
      rotulo={campo === 'assistidoEm' ? 'Assistiu hoje' : 'Executou hoje'}
      rotuloEnviando="Salvando…"
      executar={() =>
        enviarParaApi(
          'PUT',
          `/api/trilhas/planos/${planoId}/etapas/${etapa.id}/registro`,
          registroComHoje(etapa, campo, hojeNoFuso()),
        )
      }
    />
  );
}
