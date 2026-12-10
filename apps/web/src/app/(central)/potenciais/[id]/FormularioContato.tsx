'use client';

/**
 * "Registrar contato" (tela 03): grava o contato e, se preenchidos, muda a etapa e marca o próximo retorno.
 * Quem registrou é a pessoa logada: a API tira do token, o formulário nem envia.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  CANAIS_DE_CONTATO,
  ETAPAS_EDITAVEIS,
  NIVEIS_DE_INTERESSE,
  ROTULOS_DAS_ETAPAS,
  ROTULOS_DOS_CANAIS,
  ROTULOS_DOS_INTERESSES,
  hojeNoFuso,
  registrarContatoSchema,
  type EtapaDoPotencial,
  type Interacao,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../../lib/formulario';

export function FormularioContato({ potencialId, etapaAtual }: { potencialId: string; etapaAtual: EtapaDoPotencial }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [registrado, setRegistrado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const hoje = hojeNoFuso();

  async function registrar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const bruto = camposDoFormulario(formulario);
    const dados = {
      ocorridoEm: bruto['ocorridoEm'] || undefined,
      canal: bruto['canal'] ?? '',
      resposta: bruto['resposta'] ?? '',
      interesse: bruto['interesse'] || null,
      etapa: bruto['etapa'] || undefined,
      proximaAcao: bruto['proximaAcao'] || undefined,
      proximoContatoEm: bruto['proximoContatoEm'] || undefined,
    };
    const validacao = registrarContatoSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setRegistrado(false);
    setEnviando(true);
    const resultado = await enviarParaApi<Interacao>('POST', `/api/potenciais/${potencialId}/interacoes`, dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    formulario.reset();
    setRegistrado(true);
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(registrar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {registrado ? (
        <div className={ui.alertaSucesso} role="status">
          Contato registrado.
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="ocorridoEm"
          rotulo="Dia do contato"
          type="date"
          defaultValue={hoje}
          max={hoje}
          erro={erros['ocorridoEm']}
        />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="canal">
            Canal
          </label>
          <select
            className={ui.entrada}
            id="canal"
            name="canal"
            defaultValue=""
            required
            aria-invalid={erros['canal'] ? true : undefined}
          >
            <option value="" disabled>
              Escolha
            </option>
            {CANAIS_DE_CONTATO.map((canal) => (
              <option key={canal} value={canal}>
                {ROTULOS_DOS_CANAIS[canal]}
              </option>
            ))}
          </select>
          {erros['canal'] ? <span className={ui.erroDoCampo}>{erros['canal']}</span> : null}
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="interesse">
            Interesse
          </label>
          <select className={ui.entrada} id="interesse" name="interesse" defaultValue="">
            <option value="">Não avaliado</option>
            {NIVEIS_DE_INTERESSE.map((nivel) => (
              <option key={nivel} value={nivel}>
                {ROTULOS_DOS_INTERESSES[nivel]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="resposta">
          Resposta
        </label>
        <textarea
          className={ui.entrada}
          id="resposta"
          name="resposta"
          rows={2}
          maxLength={500}
          aria-describedby="resposta-aviso"
        />
        <span id="resposta-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erros['resposta'] ? <span className={ui.erroDoCampo}>{erros['resposta']}</span> : null}
      </div>
      <div className={ui.linhaDoFormulario}>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="etapaNova">
            Nova etapa
          </label>
          <select className={ui.entrada} id="etapaNova" name="etapa" defaultValue="">
            <option value="">Manter ({ROTULOS_DAS_ETAPAS[etapaAtual]})</option>
            {ETAPAS_EDITAVEIS.filter((etapa) => etapa !== etapaAtual).map((etapa) => (
              <option key={etapa} value={etapa}>
                {ROTULOS_DAS_ETAPAS[etapa]}
              </option>
            ))}
          </select>
        </div>
        <Campo nome="proximaAcao" rotulo="Próxima ação" maxLength={200} erro={erros['proximaAcao']} />
        <Campo
          nome="proximoContatoEm"
          rotulo="Próximo contato"
          type="date"
          min={hoje}
          erro={erros['proximoContatoEm']}
        />
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Registrando…' : 'Registrar contato'}
        </button>
      </div>
    </form>
  );
}
