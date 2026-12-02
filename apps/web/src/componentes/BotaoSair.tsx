'use client';

import { useRouter } from 'next/navigation';
import estilos from '../app/(central)/layout.module.css';
import { authCliente } from '../lib/auth-cliente';
import { aoEvento } from '../lib/formulario';

export function BotaoSair() {
  const roteador = useRouter();
  return (
    <button
      className={estilos.botaoSair}
      type="button"
      onClick={aoEvento(async () => {
        // Encerra a sessão NO SERVIDOR (o cookie deixa de valer), não só no navegador.
        await authCliente.signOut();
        roteador.replace('/entrar');
        roteador.refresh();
      })}
    >
      Sair
    </button>
  );
}
