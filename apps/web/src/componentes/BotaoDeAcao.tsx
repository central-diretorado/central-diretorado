'use client';

/**
 * Botão de uma ação só (cancelar, reabrir, reativar): confirma, se pedido, chama a API e recarrega a página com
 * o novo estado. O erro da API aparece ao lado do botão. Usado nas páginas de tarefa e de compromisso.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ResultadoDaApi } from '../lib/api-cliente';
import { aoEvento } from '../lib/formulario';
import ui from './ui.module.css';

interface Propriedades {
  rotulo: string;
  /** Texto do botão enquanto a API responde (ex.: "Cancelando…"). */
  rotuloEnviando: string;
  executar: () => Promise<ResultadoDaApi<unknown>>;
  /** Pergunta antes de agir. Use nas ações que tiram algo da lista (cancelar). */
  confirmacao?: string;
  perigo?: boolean;
}

export function BotaoDeAcao({ rotulo, rotuloEnviando, executar, confirmacao, perigo = false }: Propriedades) {
  const roteador = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const acionar = aoEvento(async () => {
    if (confirmacao && !window.confirm(confirmacao)) return;
    setErro(null);
    setEnviando(true);
    const resultado = await executar();
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      return;
    }
    roteador.refresh();
  });

  return (
    <div className={ui.acoes}>
      <button
        className={perigo ? ui.botaoPerigo : ui.botaoSecundario}
        type="button"
        onClick={acionar}
        disabled={enviando}
      >
        {enviando ? rotuloEnviando : rotulo}
      </button>
      {erro ? (
        <span className={ui.erroDoCampo} role="alert">
          {erro}
        </span>
      ) : null}
    </div>
  );
}
