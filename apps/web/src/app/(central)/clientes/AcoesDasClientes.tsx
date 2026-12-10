'use client';

/** Ações de uma chamada só nas clientes: arquivar e desarquivar a ficha. */
import { BotaoDeAcao } from '../../../componentes/BotaoDeAcao';
import { enviarParaApi } from '../../../lib/api-cliente';

export function ArquivarCliente({ clienteId }: { clienteId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Arquivar cliente"
      rotuloEnviando="Arquivando…"
      confirmacao="Arquivar esta cliente? A ficha sai da lista e fica somente leitura. Nada é apagado."
      executar={() => enviarParaApi('POST', `/api/clientes/${clienteId}/arquivar`)}
    />
  );
}

export function DesarquivarCliente({ clienteId }: { clienteId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Desarquivar cliente"
      rotuloEnviando="Desarquivando…"
      executar={() => enviarParaApi('POST', `/api/clientes/${clienteId}/desarquivar`)}
    />
  );
}
