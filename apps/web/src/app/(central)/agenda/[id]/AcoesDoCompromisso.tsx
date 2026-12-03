'use client';

/**
 * Cancelar e reativar um compromisso. Cancelado, ele sai da agenda e fica somente leitura até ser reativado
 * (docs/servicos/execucao.md#agenda); nada é apagado, e o histórico de alterações guarda cada passo.
 */
import type { Compromisso } from '@central/contratos';
import { BotaoDeAcao } from '../../../../componentes/BotaoDeAcao';
import { enviarParaApi } from '../../../../lib/api-cliente';

export function CancelarCompromisso({ compromissoId }: { compromissoId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Cancelar compromisso"
      rotuloEnviando="Cancelando…"
      confirmacao="Cancelar este compromisso? Ele sai da agenda e pode ser reativado depois."
      executar={() => enviarParaApi<Compromisso>('PATCH', `/api/agenda/${compromissoId}`, { estado: 'cancelado' })}
    />
  );
}

export function ReativarCompromisso({ compromissoId }: { compromissoId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Reativar compromisso"
      rotuloEnviando="Reativando…"
      executar={() => enviarParaApi<Compromisso>('POST', `/api/agenda/${compromissoId}/reativacao`)}
    />
  );
}
