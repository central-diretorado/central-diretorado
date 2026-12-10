'use client';

/**
 * Registro do consentimento de ofertas na ficha da cliente.
 *
 * - A ação vem da situação atual: quem não aceita pode passar a aceitar; quem aceita pode pedir para parar.
 * - Antes do "sim", a consultora envia o texto à cliente (o botão copia para colar no WhatsApp) e só registra
 *   depois da resposta. O texto gravado é o que o servidor monta com o nome configurado na unidade; o que aparece
 *   aqui é o mesmo modelo, para a consultora enviar.
 * - A data é a da resposta da cliente, nunca no futuro. Quando e por quem o registro foi feito, o servidor grava.
 */
import {
  CANAIS_DA_CLIENTE,
  ROTULOS_DOS_CANAIS_DA_CLIENTE,
  hojeNoFuso,
  registrarConsentimentoDeOfertasSchema,
  type Cliente,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { dadosDoRegistroDeConsentimento } from '../../../../lib/clientes';
import { aoEvento } from '../../../../lib/formulario';

interface Propriedades {
  clienteId: string;
  /** Situação atual: define se o registro é uma concessão ou uma revogação. */
  aceita: boolean;
  /** Texto que a concessão vai gravar; `null` sem o nome da consultora configurado. */
  textoDoConsentimento: string | null;
}

export function RegistroDoConsentimento({ clienteId, aceita, textoDoConsentimento }: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [copia, setCopia] = useState<'copiado' | 'falhou' | null>(null);
  const hoje = hojeNoFuso();

  async function copiar() {
    if (!textoDoConsentimento) return;
    try {
      await navigator.clipboard.writeText(textoDoConsentimento);
      setCopia('copiado');
    } catch {
      setCopia('falhou');
    }
  }

  async function registrar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = dadosDoRegistroDeConsentimento(new FormData(evento.currentTarget), !aceita);
    const validacao = registrarConsentimentoDeOfertasSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<Cliente>('POST', `/api/clientes/${clienteId}/consentimentos`, dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    setCopia(null);
    roteador.refresh();
  }

  if (!aceita && !textoDoConsentimento) return null;

  return (
    <form className={ui.formulario} onSubmit={aoEvento(registrar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {aceita ? (
        <p className={ui.texto}>Quando a cliente pedir para parar de receber ofertas, registre aqui.</p>
      ) : (
        <>
          <p className={ui.texto}>
            Envie este texto à cliente, por exemplo pelo WhatsApp, e registre o &quot;sim&quot; só depois da resposta
            dela:
          </p>
          <blockquote className={ui.alertaInfo} id="texto-do-consentimento">
            {textoDoConsentimento}
          </blockquote>
          <div className={ui.acoes}>
            <button
              className={ui.botaoSecundario}
              type="button"
              onClick={aoEvento(copiar)}
              aria-describedby="texto-do-consentimento"
            >
              {copia === 'copiado' ? 'Texto copiado' : 'Copiar texto'}
            </button>
            {copia === 'falhou' ? (
              <span className={ui.ajuda} role="status">
                Não foi possível copiar. Selecione o texto e copie.
              </span>
            ) : null}
          </div>
        </>
      )}
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="data"
          rotulo={aceita ? 'Dia em que pediu para parar' : 'Dia em que a cliente aceitou'}
          type="date"
          defaultValue={hoje}
          max={hoje}
          erro={erros['data']}
          required
        />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="canal">
            {aceita ? 'Por onde pediu' : 'Por onde aceitou'}
          </label>
          <select
            className={ui.entrada}
            id="canal"
            name="canal"
            defaultValue=""
            required
            aria-invalid={erros['canal'] ? true : undefined}
            aria-describedby={erros['canal'] ? 'canal-erro' : undefined}
          >
            <option value="">Escolha</option>
            {CANAIS_DA_CLIENTE.map((canal) => (
              <option key={canal} value={canal}>
                {ROTULOS_DOS_CANAIS_DA_CLIENTE[canal]}
              </option>
            ))}
          </select>
          {erros['canal'] ? (
            <span id="canal-erro" className={ui.erroDoCampo} role="alert">
              {erros['canal']}
            </span>
          ) : null}
        </div>
      </div>
      <div className={ui.acoes}>
        <button className={aceita ? ui.botaoPerigo : ui.botao} type="submit" disabled={enviando}>
          {enviando
            ? 'Registrando…'
            : aceita
              ? 'Registrar: a cliente pediu para parar'
              : 'Registrar: a cliente aceitou receber ofertas'}
        </button>
      </div>
    </form>
  );
}
