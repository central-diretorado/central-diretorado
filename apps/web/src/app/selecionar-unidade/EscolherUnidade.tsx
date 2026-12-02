'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import estilos from '../acesso.module.css';
import ui from '../../componentes/ui.module.css';
import { authCliente } from '../../lib/auth-cliente';
import { aoEvento } from '../../lib/formulario';

export function EscolherUnidade({ unidades }: { unidades: { id: string; nome: string }[] }) {
  const roteador = useRouter();
  const [erro, setErro] = useState<string | null>(null);

  if (unidades.length === 0) {
    return (
      <div className={ui.alertaInfo}>
        Sua conta ainda não está vinculada a nenhuma unidade. Peça um convite à diretora da unidade.
      </div>
    );
  }

  async function escolher(unidadeId: string) {
    setErro(null);
    // A API confere se você é membro da unidade antes de ativá-la.
    const { error } = await authCliente.organization.setActive({ organizationId: unidadeId });
    if (error) {
      setErro('Não foi possível abrir esta unidade.');
      return;
    }
    roteador.replace('/');
    roteador.refresh();
  }

  return (
    <>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <ul className={estilos.listaDeUnidades}>
        {unidades.map((unidade) => (
          <li key={unidade.id}>
            <button className={ui.botaoSecundario} type="button" onClick={aoEvento(() => escolher(unidade.id))}>
              {unidade.nome}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
