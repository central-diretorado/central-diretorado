'use client';

import ui from '../componentes/ui.module.css';

/**
 * Erro inesperado numa página. Mostra só uma mensagem genérica e o código (digest) para o suporte:
 * em produção o Next nunca envia a mensagem original do erro do servidor ao navegador.
 */
export default function ErroDaPagina({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className={ui.cartao} role="alert">
      <h1 className={ui.secaoTitulo}>Algo deu errado</h1>
      <p className={ui.texto}>Tente de novo. Se continuar, informe este código ao suporte: {error.digest ?? '—'}</p>
      <div className={ui.acoes}>
        <button className={ui.botao} type="button" onClick={reset}>
          Tentar de novo
        </button>
      </div>
    </div>
  );
}
