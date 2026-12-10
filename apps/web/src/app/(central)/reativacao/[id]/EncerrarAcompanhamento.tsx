'use client';

/** Encerra o acompanhamento sem reativação. O motivo é obrigatório e fica no histórico; nada é apagado. */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  encerrarAcompanhamentoSchema,
  type AcompanhamentoDeReativacao,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../../lib/formulario';

export function EncerrarAcompanhamento({ acompanhamentoId }: { acompanhamentoId: string }) {
  const roteador = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function encerrar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = { motivo: camposDoFormulario(evento.currentTarget)['motivo'] ?? '' };
    const validacao = encerrarAcompanhamentoSchema.safeParse(dados);
    if (!validacao.success) {
      setErro(validacao.error.issues[0]?.message ?? 'Informe o motivo.');
      return;
    }
    if (!window.confirm('Encerrar este acompanhamento sem reativação? Ele vira histórico e não muda mais.')) return;
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<AcompanhamentoDeReativacao>(
      'POST',
      `/api/reativacao/acompanhamentos/${acompanhamentoId}/encerramento`,
      validacao.data,
    );
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      return;
    }
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(encerrar)} noValidate>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="motivo">
          Motivo
        </label>
        <textarea
          className={ui.entrada}
          id="motivo"
          name="motivo"
          rows={2}
          maxLength={500}
          required
          aria-invalid={erro ? true : undefined}
          aria-describedby="motivo-aviso"
        />
        <span id="motivo-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erro ? (
          <span className={ui.erroDoCampo} role="alert">
            {erro}
          </span>
        ) : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botaoPerigo} type="submit" disabled={enviando}>
          {enviando ? 'Encerrando…' : 'Encerrar sem reativação'}
        </button>
      </div>
    </form>
  );
}
