'use client';

/**
 * Formulário de marco de carreira (criar e editar). O critério fica em texto: o sistema não calcula elegibilidade
 * enquanto os critérios não forem confirmados no regulamento. Valida no navegador com o MESMO schema da API.
 */
import { atualizarMarcoSchema, criarMarcoSchema, type Marco } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

/** Data vazia vira nula (apaga a data gravada). */
const dataOuNulo = (texto: string | undefined) => (texto ? texto : null);

export function FormularioMarco({ marco }: { marco?: Marco }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(marco);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      nome: bruto['nome'] ?? '',
      criterio: bruto['criterio'] ?? '',
      dataAlvo: dataOuNulo(bruto['dataAlvo']),
      alcancadoEm: dataOuNulo(bruto['alcancadoEm']),
      observacoes: bruto['observacoes'] ?? '',
    };
    const validacao = (editando ? atualizarMarcoSchema : criarMarcoSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Marco>('PATCH', `/api/metas/marcos/${marco?.id}`, validacao.data)
      : await enviarParaApi<Marco>('POST', '/api/metas/marcos', validacao.data);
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
      roteador.push(`/metas/marcos/${resultado.dados.id}`);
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
        nome="nome"
        rotulo="Nome"
        defaultValue={marco?.nome}
        erro={erros['nome']}
        maxLength={100}
        placeholder="Ex.: Qualificação, Diretoria, Carro Rosa"
        required
      />
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="criterio">
          Critério
        </label>
        <textarea
          className={ui.entrada}
          id="criterio"
          name="criterio"
          rows={2}
          maxLength={1000}
          defaultValue={marco?.criterio ?? ''}
          aria-describedby="criterio-ajuda"
        />
        <span id="criterio-ajuda" className={ui.ajuda}>
          Como está no regulamento vigente. Enquanto não for confirmado, escreva &quot;a validar&quot;.
        </span>
        {erros['criterio'] ? <span className={ui.erroDoCampo}>{erros['criterio']}</span> : null}
      </div>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="dataAlvo"
          rotulo="Data-alvo"
          type="date"
          defaultValue={marco?.dataAlvo ?? ''}
          erro={erros['dataAlvo']}
        />
        <Campo
          nome="alcancadoEm"
          rotulo="Alcançado em"
          type="date"
          defaultValue={marco?.alcancadoEm ?? ''}
          erro={erros['alcancadoEm']}
          ajuda="Deixe vazio enquanto não for alcançado."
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
          rows={2}
          maxLength={1000}
          defaultValue={marco?.observacoes ?? ''}
        />
        {erros['observacoes'] ? <span className={ui.erroDoCampo}>{erros['observacoes']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar marco'}
        </button>
      </div>
    </form>
  );
}
