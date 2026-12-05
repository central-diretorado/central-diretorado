'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento } from '../../../../lib/formulario';

/**
 * Arquivar não apaga nada: a consultora sai das listas de ativas e o histórico continua.
 * O botão de volta se chama "Desarquivar" (não "Reativar"): reativação, na tela 04, é trazer uma consultora
 * inativa de volta à atividade. A rota continua `/reativar` para não quebrar o contrato (glossário).
 */
export function BotaoArquivar({ consultoraId, arquivada }: { consultoraId: string; arquivada: boolean }) {
  const roteador = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function alternar() {
    if (!arquivada && !window.confirm('Arquivar esta consultora? Ela sai das listas de ativas, mas nada é apagado.')) {
      return;
    }
    setEnviando(true);
    const resultado = await enviarParaApi(
      'POST',
      `/api/consultoras/${consultoraId}/${arquivada ? 'reativar' : 'arquivar'}`,
    );
    setEnviando(false);
    if (!resultado.ok) setErro(resultado.mensagem);
    else roteador.refresh();
  }

  return (
    <div className={ui.acoes}>
      {erro ? <span className={ui.erroDoCampo}>{erro}</span> : null}
      <button
        className={arquivada ? ui.botaoSecundario : ui.botaoPerigo}
        type="button"
        onClick={aoEvento(alternar)}
        disabled={enviando}
      >
        {arquivada ? 'Desarquivar' : 'Arquivar'}
      </button>
    </div>
  );
}
