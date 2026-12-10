'use client';

/**
 * Formulário de compromisso (criar e editar). Valida no navegador com o MESMO schema da API
 * (@central/contratos); a API valida de novo e a regra que vale é a dela.
 *
 * Início e término sempre vão juntos, e vazio vira `null`: na edição, a API recusa um sem o outro, para o término
 * nunca ficar antes de um início já guardado. Cancelar tem botão próprio na página do compromisso.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  PRIMEIRO_DIA_DA_AGENDA,
  ROTULOS_DOS_TIPOS_DE_COMPROMISSO,
  TIPOS_DE_COMPROMISSO,
  ULTIMO_DIA_DA_AGENDA,
  atualizarCompromissoSchema,
  criarCompromissoSchema,
  type Compromisso,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import {
  CampoDoResponsavel,
  CampoDoVinculo,
  valorDoVinculo,
  vinculoDoCampo,
  type Opcao,
} from '../../../componentes/CamposDeReferencia';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

interface Propriedades {
  compromisso?: Compromisso;
  /** Pessoas com acesso à unidade (responsável). */
  pessoas: Opcao[];
  /** Quem está usando: é o responsável sugerido num compromisso novo. */
  usuarioId: string;
  vinculos: { consultoras: Opcao[]; potenciais: Opcao[] };
  /** Dia já escolhido ao abrir (ex.: "+ Novo" num dia da semana), AAAA-MM-DD. */
  diaInicial?: string;
  /** Vínculo já escolhido ao abrir (ex.: "+ Novo compromisso" no perfil da consultora), "tipo:id". */
  vinculoInicial?: string;
}

export function FormularioCompromisso({
  compromisso,
  pessoas,
  usuarioId,
  vinculos,
  diaInicial,
  vinculoInicial,
}: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(compromisso);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      titulo: bruto['titulo'] ?? '',
      tipo: bruto['tipo'] || undefined,
      data: bruto['data'] ?? '',
      horaInicio: bruto['horaInicio'] || null,
      horaFim: bruto['horaFim'] || null,
      local: bruto['local'] ?? '',
      descricao: bruto['descricao'] ?? '',
      responsavelId: bruto['responsavelId'] || null,
      vinculo: vinculoDoCampo(bruto['vinculo']),
    };
    const validacao = (editando ? atualizarCompromissoSchema : criarCompromissoSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = compromisso
      ? await enviarParaApi<Compromisso>('PATCH', `/api/agenda/${compromisso.id}`, dados)
      : await enviarParaApi<Compromisso>('POST', '/api/agenda', dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    if (editando) {
      setSalvo(true);
      roteador.refresh();
    } else {
      roteador.push(`/agenda/${resultado.dados.id}`);
    }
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
          Alterações salvas.
        </div>
      ) : null}
      <Campo
        nome="titulo"
        rotulo="Título"
        defaultValue={compromisso?.titulo}
        erro={erros['titulo']}
        maxLength={200}
        placeholder="Ex.: entrevista de início com a Bruna"
        required
      />
      <div className={ui.linhaDoFormulario}>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="tipo">
            Tipo
          </label>
          <select
            className={ui.entrada}
            id="tipo"
            name="tipo"
            defaultValue={compromisso?.tipo ?? ''}
            required
            aria-invalid={erros['tipo'] ? true : undefined}
            aria-describedby={erros['tipo'] ? 'tipo-erro' : undefined}
          >
            <option value="" disabled>
              Escolha o tipo
            </option>
            {TIPOS_DE_COMPROMISSO.map((tipo) => (
              <option key={tipo} value={tipo}>
                {ROTULOS_DOS_TIPOS_DE_COMPROMISSO[tipo]}
              </option>
            ))}
          </select>
          {erros['tipo'] ? (
            <span className={ui.erroDoCampo} id="tipo-erro" role="alert">
              {erros['tipo']}
            </span>
          ) : null}
        </div>
        <Campo
          nome="data"
          rotulo="Dia"
          type="date"
          defaultValue={compromisso?.data ?? diaInicial ?? ''}
          min={PRIMEIRO_DIA_DA_AGENDA}
          max={ULTIMO_DIA_DA_AGENDA}
          erro={erros['data']}
          required
        />
      </div>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="horaInicio"
          rotulo="Início"
          type="time"
          defaultValue={compromisso?.horaInicio ?? ''}
          erro={erros['horaInicio']}
          ajuda="Em branco: o compromisso vale para o dia, sem horário marcado."
        />
        <Campo
          nome="horaFim"
          rotulo="Término"
          type="time"
          defaultValue={compromisso?.horaFim ?? ''}
          erro={erros['horaFim']}
          ajuda="Opcional. No mesmo dia, depois do início."
        />
      </div>
      <Campo
        nome="local"
        rotulo="Local"
        defaultValue={compromisso?.local ?? ''}
        erro={erros['local']}
        maxLength={200}
        placeholder="Ex.: escritório, casa da cliente, videochamada"
      />
      <div className={ui.linhaDoFormulario}>
        <CampoDoResponsavel
          pessoas={pessoas}
          usuarioId={usuarioId}
          valorInicial={compromisso ? (compromisso.responsavelId ?? '') : usuarioId}
          erro={erros['responsavelId']}
        />
        <CampoDoVinculo
          vinculos={vinculos}
          valorInicial={compromisso ? valorDoVinculo(compromisso.vinculo) : (vinculoInicial ?? '')}
          erro={erros['vinculo']}
          ajuda="O compromisso aparece também no perfil da consultora ou do potencial."
        />
      </div>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="descricao">
          Descrição
        </label>
        <textarea
          className={ui.entrada}
          id="descricao"
          name="descricao"
          rows={3}
          maxLength={2000}
          defaultValue={compromisso?.descricao ?? ''}
          aria-describedby="descricao-aviso"
        />
        <span id="descricao-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erros['descricao'] ? <span className={ui.erroDoCampo}>{erros['descricao']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar compromisso'}
        </button>
      </div>
    </form>
  );
}
