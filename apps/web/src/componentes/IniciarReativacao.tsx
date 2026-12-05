'use client';

/**
 * "Iniciar reativação": abre o acompanhamento (plano de ação) de uma consultora da base e leva para ele.
 * Quem decide se pode (está na base, não está arquivada, não tem outro em andamento) é a API; a mensagem dela
 * aparece aqui.
 */
import type { AcompanhamentoDeReativacao } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { enviarParaApi } from '../lib/api-cliente';
import { aoEvento } from '../lib/formulario';
import ui from './ui.module.css';

export function IniciarReativacao({
  consultoraId,
  rotulo = 'Iniciar reativação',
}: {
  consultoraId: string;
  rotulo?: string;
}) {
  const roteador = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function iniciar() {
    setEnviando(true);
    setErro(null);
    const resultado = await enviarParaApi<AcompanhamentoDeReativacao>('POST', '/api/reativacao/acompanhamentos', {
      consultoraId,
    });
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      return;
    }
    roteador.push(`/reativacao/${resultado.dados.id}`);
  }

  return (
    <span className={ui.acoes}>
      <button className={ui.botaoSecundario} type="button" onClick={aoEvento(iniciar)} disabled={enviando}>
        {enviando ? 'Abrindo…' : rotulo}
      </button>
      {erro ? (
        <span className={ui.erroDoCampo} role="alert">
          {erro}
        </span>
      ) : null}
    </span>
  );
}
