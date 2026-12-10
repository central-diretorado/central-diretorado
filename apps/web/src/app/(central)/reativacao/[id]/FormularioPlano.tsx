'use client';

/**
 * Plano de ação do acompanhamento: etapa, próxima ação, próximo contato e observações. A situação (reativada ou
 * encerrada) não muda por aqui: vem do status oficial ou do encerramento.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  ETAPAS_DA_REATIVACAO,
  ROTULOS_DAS_ETAPAS_DA_REATIVACAO,
  atualizarAcompanhamentoSchema,
  type AcompanhamentoDeReativacao,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../../lib/formulario';

export function FormularioPlano({ acompanhamento }: { acompanhamento: AcompanhamentoDeReativacao }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      etapa: bruto['etapa'] ?? acompanhamento.etapa,
      proximaAcao: bruto['proximaAcao'] ?? '',
      // Data apagada no formulário = sem próximo contato.
      proximoContatoEm: bruto['proximoContatoEm'] || null,
      observacoes: bruto['observacoes'] ?? '',
    };
    const validacao = atualizarAcompanhamentoSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = await enviarParaApi<AcompanhamentoDeReativacao>(
      'PATCH',
      `/api/reativacao/acompanhamentos/${acompanhamento.id}`,
      dados,
    );
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    setSalvo(true);
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {salvo ? (
        <div className={ui.alertaSucesso} role="status">
          Plano salvo.
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="etapa">
            Etapa
          </label>
          <select className={ui.entrada} id="etapa" name="etapa" defaultValue={acompanhamento.etapa}>
            {ETAPAS_DA_REATIVACAO.map((etapa) => (
              <option key={etapa} value={etapa}>
                {ROTULOS_DAS_ETAPAS_DA_REATIVACAO[etapa]}
              </option>
            ))}
          </select>
        </div>
        <Campo
          nome="proximaAcao"
          rotulo="Próxima ação"
          maxLength={200}
          defaultValue={acompanhamento.proximaAcao ?? ''}
          erro={erros['proximaAcao']}
        />
        <Campo
          nome="proximoContatoEm"
          rotulo="Próximo contato"
          type="date"
          defaultValue={acompanhamento.proximoContatoEm ?? ''}
          erro={erros['proximoContatoEm']}
        />
      </div>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="observacoes">
          Observações
        </label>
        <textarea
          className={ui.entrada}
          id="observacoes"
          name="observacoes"
          rows={3}
          maxLength={2000}
          defaultValue={acompanhamento.observacoes ?? ''}
          aria-describedby="observacoes-aviso"
        />
        <span id="observacoes-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erros['observacoes'] ? <span className={ui.erroDoCampo}>{erros['observacoes']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar plano'}
        </button>
      </div>
    </form>
  );
}
