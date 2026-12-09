'use client';

/**
 * Formulário de uma etapa (um dia): tema, conteúdo, tarefa e link. Serve à trilha padrão e ao plano individual: o
 * endereço da API diz qual. Sem `etapa`, inclui no fim da lista e limpa o formulário; com `etapa`, altera e volta
 * para `voltarPara`. Valida no navegador com o MESMO schema da API (link só https).
 */
import { etapaSchema, type Etapa } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

interface Propriedades {
  /** `/api/trilhas/{id}/etapas` ou `/api/trilhas/planos/{id}/etapas`. */
  enderecoDasEtapas: string;
  etapa?: Etapa;
  /** Para onde ir depois de alterar uma etapa. */
  voltarPara?: string;
}

export function FormularioEtapa({ enderecoDasEtapas, etapa, voltarPara }: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [incluida, setIncluida] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(etapa);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const bruto = camposDoFormulario(formulario);
    // Sem isso, o "Etapa incluída" da vez anterior fica ao lado do erro e parece que esta também entrou.
    setIncluida(false);
    const validacao = etapaSchema.safeParse({
      tema: bruto['tema'] ?? '',
      conteudo: bruto['conteudo'] ?? '',
      tarefa: bruto['tarefa'] ?? '',
      link: bruto['link'] ?? '',
    });
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setIncluida(false);
    setEnviando(true);
    const resultado = etapa
      ? await enviarParaApi<unknown>('PUT', `${enderecoDasEtapas}/${etapa.id}`, validacao.data)
      : await enviarParaApi<unknown>('POST', enderecoDasEtapas, validacao.data);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    if (editando && voltarPara) {
      roteador.push(voltarPara);
      return;
    }
    formulario.reset();
    setIncluida(true);
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {incluida ? (
        <div className={ui.alertaSucesso} role="status">
          Etapa incluída no fim da lista.
        </div>
      ) : null}
      <Campo
        nome="tema"
        rotulo="Tema"
        defaultValue={etapa?.tema}
        erro={erros['tema']}
        maxLength={100}
        placeholder="Ex.: Dia 1 — boas-vindas"
        required
      />
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="conteudo">
          Conteúdo
        </label>
        <textarea
          className={ui.entrada}
          id="conteudo"
          name="conteudo"
          rows={3}
          maxLength={2000}
          defaultValue={etapa?.conteudo ?? ''}
        />
        {erros['conteudo'] ? <span className={ui.erroDoCampo}>{erros['conteudo']}</span> : null}
      </div>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="tarefa">
          Tarefa do dia
        </label>
        <textarea
          className={ui.entrada}
          id="tarefa"
          name="tarefa"
          rows={2}
          maxLength={1000}
          defaultValue={etapa?.tarefa ?? ''}
        />
        {erros['tarefa'] ? <span className={ui.erroDoCampo}>{erros['tarefa']}</span> : null}
      </div>
      <Campo
        nome="link"
        rotulo="Link do conteúdo"
        type="url"
        inputMode="url"
        defaultValue={etapa?.link ?? ''}
        erro={erros['link']}
        maxLength={500}
        placeholder="https://"
        ajuda="Opcional. Só links que começam com https://."
      />
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar etapa' : 'Incluir etapa'}
        </button>
      </div>
    </form>
  );
}
