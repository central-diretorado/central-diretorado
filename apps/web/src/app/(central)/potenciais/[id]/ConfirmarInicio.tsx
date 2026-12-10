'use client';

/**
 * Confirmar início: cria a consultora com os dados do potencial ou vincula uma já cadastrada,
 * "sem repetir o cadastro" (PDF, tela 03). A API faz tudo numa transação só.
 */
import { converterPotencialSchema, hojeNoFuso, type ConversaoDePotencial } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../../lib/formulario';

interface Propriedades {
  potencialId: string;
  iniciadoraId: string | null;
  consultoras: { id: string; nome: string }[];
}

export function ConfirmarInicio({ potencialId, iniciadoraId, consultoras }: Propriedades) {
  const roteador = useRouter();
  const [modo, setModo] = useState<'criar' | 'vincular'>('criar');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function confirmar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados =
      modo === 'criar'
        ? {
            modo,
            codigoMk: bruto['codigoMk'] || null,
            dataInicio: bruto['dataInicio'] || null,
            iniciadoraId: bruto['iniciadoraId'] || null,
          }
        : { modo, consultoraId: bruto['consultoraId'] ?? '' };
    const validacao = converterPotencialSchema.safeParse(dados);
    if (!validacao.success) {
      const porCampo = Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]));
      // Seleção vazia: o schema de ID diria "Identificador inválido.", que não explica nada a quem não escolheu.
      if (modo === 'vincular' && !bruto['consultoraId']) porCampo['consultoraId'] = 'Escolha a consultora.';
      setErros(porCampo);
      return;
    }
    if (!window.confirm('Confirmar o início? O potencial vira consultora e passa a contar nas metas do mês.')) return;
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<ConversaoDePotencial>(
      'POST',
      `/api/potenciais/${potencialId}/conversao`,
      dados,
    );
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(confirmar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <fieldset className={ui.grupoDeOpcoes}>
        <legend className={ui.rotulo}>Cadastro da consultora</legend>
        <label>
          <input type="radio" name="modo" checked={modo === 'criar'} onChange={() => setModo('criar')} /> Criar com os
          dados deste potencial
        </label>
        <label>
          <input type="radio" name="modo" checked={modo === 'vincular'} onChange={() => setModo('vincular')} /> Já está
          cadastrada: vincular
        </label>
      </fieldset>
      {modo === 'criar' ? (
        <div className={ui.linhaDoFormulario}>
          <Campo
            nome="codigoMk"
            rotulo="Código MK"
            maxLength={20}
            erro={erros['codigoMk']}
            ajuda="Pode ficar em branco e ser preenchido depois."
          />
          <Campo
            nome="dataInicio"
            rotulo="Data de início"
            type="date"
            defaultValue={hojeNoFuso()}
            erro={erros['dataInicio']}
          />
          <div className={ui.campo}>
            <label className={ui.rotulo} htmlFor="iniciadoraConversao">
              Iniciadora
            </label>
            <select
              className={ui.entrada}
              id="iniciadoraConversao"
              name="iniciadoraId"
              defaultValue={iniciadoraId ?? ''}
            >
              <option value="">Sem iniciadora registrada</option>
              {consultoras.map((consultora) => (
                <option key={consultora.id} value={consultora.id}>
                  {consultora.nome}
                </option>
              ))}
            </select>
            {erros['iniciadoraId'] ? <span className={ui.erroDoCampo}>{erros['iniciadoraId']}</span> : null}
          </div>
        </div>
      ) : (
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="consultoraId">
            Consultora
          </label>
          <select
            className={ui.entrada}
            id="consultoraId"
            name="consultoraId"
            defaultValue=""
            aria-invalid={erros['consultoraId'] ? true : undefined}
            aria-describedby={erros['consultoraId'] ? 'consultoraId-erro' : undefined}
          >
            <option value="" disabled>
              Escolha a consultora
            </option>
            {consultoras.map((consultora) => (
              <option key={consultora.id} value={consultora.id}>
                {consultora.nome}
              </option>
            ))}
          </select>
          {erros['consultoraId'] ? (
            <span id="consultoraId-erro" className={ui.erroDoCampo} role="alert">
              {erros['consultoraId']}
            </span>
          ) : null}
        </div>
      )}
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Confirmando…' : 'Confirmar início'}
        </button>
      </div>
    </form>
  );
}
