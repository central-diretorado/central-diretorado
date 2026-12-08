'use client';

/** Ações de uma chamada só nas Metas: reabrir o mês, arquivar e desarquivar um marco. */
import type { Marco, MesDeMetas } from '@central/contratos';
import { BotaoDeAcao } from '../../../componentes/BotaoDeAcao';
import { enviarParaApi } from '../../../lib/api-cliente';

/** Reabrir apaga os números do fechamento (o histórico de alterações guarda os anteriores). */
export function ReabrirMes({ mes }: { mes: string }) {
  return (
    <BotaoDeAcao
      rotulo="Reabrir o mês"
      rotuloEnviando="Reabrindo…"
      confirmacao="Reabrir este mês? Os números do fechamento (inícios, ativas e A3) saem do histórico até o mês ser fechado de novo."
      executar={() => enviarParaApi<MesDeMetas>('POST', `/api/metas/${mes}/reabertura`)}
    />
  );
}

export function ArquivarMarco({ marcoId }: { marcoId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Arquivar marco"
      rotuloEnviando="Arquivando…"
      confirmacao="Arquivar este marco? Ele sai da lista, e dá para desarquivar depois."
      executar={() => enviarParaApi<Marco>('POST', `/api/metas/marcos/${marcoId}/arquivar`)}
    />
  );
}

export function DesarquivarMarco({ marcoId }: { marcoId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Desarquivar marco"
      rotuloEnviando="Desarquivando…"
      executar={() => enviarParaApi<Marco>('POST', `/api/metas/marcos/${marcoId}/desarquivar`)}
    />
  );
}
