'use client';

/** Formulário da trilha padrão (criar e editar nome e descrição). Valida no navegador com o MESMO schema da API. */
import { atualizarTrilhaSchema, criarTrilhaSchema, type Trilha } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

export function FormularioTrilha({ trilha }: { trilha?: Trilha }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(trilha);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = { nome: bruto['nome'] ?? '', descricao: bruto['descricao'] ?? '' };
    const validacao = (editando ? atualizarTrilhaSchema : criarTrilhaSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Trilha>('PATCH', `/api/trilhas/${trilha?.id}`, validacao.data)
      : await enviarParaApi<Trilha>('POST', '/api/trilhas', validacao.data);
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
      roteador.push(`/trilhas/${resultado.dados.id}`);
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
        defaultValue={trilha?.nome}
        erro={erros['nome']}
        maxLength={100}
        placeholder="Ex.: Primeiros 30 dias"
        required
      />
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="descricao">
          Descrição
        </label>
        <textarea
          className={ui.entrada}
          id="descricao"
          name="descricao"
          rows={2}
          maxLength={1000}
          defaultValue={trilha?.descricao ?? ''}
        />
        {erros['descricao'] ? <span className={ui.erroDoCampo}>{erros['descricao']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar trilha'}
        </button>
      </div>
    </form>
  );
}
