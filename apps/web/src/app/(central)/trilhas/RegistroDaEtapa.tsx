'use client';

/**
 * "Assistiu x executou" de uma etapa do plano, com as datas escolhidas e observações. O registro substitui o anterior:
 * data apagada fica vazia. Datas no futuro são recusadas pela API.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  registrarEtapaDoPlanoSchema,
  type EtapaDoPlano,
  type PlanoIndividual,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

const dataOuNulo = (texto: string | undefined) => (texto ? texto : null);

export function RegistroDaEtapa({ planoId, etapa }: { planoId: string; etapa: EtapaDoPlano }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const validacao = registrarEtapaDoPlanoSchema.safeParse({
      assistidoEm: dataOuNulo(bruto['assistidoEm']),
      executadoEm: dataOuNulo(bruto['executadoEm']),
      observacoes: bruto['observacoesDoRegistro'] ?? '',
    });
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = await enviarParaApi<PlanoIndividual>(
      'PUT',
      `/api/trilhas/planos/${planoId}/etapas/${etapa.id}/registro`,
      validacao.data,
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
          Registro salvo.
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="assistidoEm"
          rotulo="Assistiu em"
          type="date"
          defaultValue={etapa.assistidoEm ?? ''}
          erro={erros['assistidoEm']}
          ajuda="Deixe vazio se ainda não assistiu."
        />
        <Campo
          nome="executadoEm"
          rotulo="Executou em"
          type="date"
          defaultValue={etapa.executadoEm ?? ''}
          erro={erros['executadoEm']}
          ajuda="Dia em que fez a tarefa."
        />
      </div>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="observacoesDoRegistro">
          Observações
        </label>
        <textarea
          className={ui.entrada}
          id="observacoesDoRegistro"
          name="observacoesDoRegistro"
          rows={2}
          maxLength={1000}
          defaultValue={etapa.observacoes ?? ''}
          aria-describedby="observacoesDoRegistro-aviso"
        />
        <span id="observacoesDoRegistro-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erros['observacoes'] ? <span className={ui.erroDoCampo}>{erros['observacoes']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar registro'}
        </button>
      </div>
    </form>
  );
}
