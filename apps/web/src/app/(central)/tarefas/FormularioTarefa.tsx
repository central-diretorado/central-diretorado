'use client';

/**
 * Formulário de tarefa (criar e editar). Valida no navegador com o MESMO schema da API
 * (@central/contratos); a API valida de novo e a regra que vale é a dela.
 *
 * O estado aqui é só entre os abertos (pendente, em andamento, em espera): concluir pede resultado e data, e
 * cancelar pede confirmação, por isso os dois têm botões próprios na página da tarefa.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  ESTADOS_ABERTOS,
  PRIORIDADES_DA_TAREFA,
  ROTULOS_DAS_PRIORIDADES,
  ROTULOS_DOS_ESTADOS,
  atualizarTarefaSchema,
  criarTarefaSchema,
  type Tarefa,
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
  tarefa?: Tarefa;
  /** Pessoas com acesso à unidade (responsável). */
  pessoas: Opcao[];
  /** Quem está usando: é o responsável sugerido numa tarefa nova. */
  usuarioId: string;
  vinculos: { consultoras: Opcao[]; potenciais: Opcao[] };
  /** Vínculo já escolhido ao abrir (ex.: "Nova tarefa" a partir do perfil da consultora), "tipo:id". */
  vinculoInicial?: string;
}

export function FormularioTarefa({ tarefa, pessoas, usuarioId, vinculos, vinculoInicial }: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(tarefa);
  const responsavelAtual = tarefa ? (tarefa.responsavelId ?? '') : usuarioId;
  const vinculoAtual = tarefa ? valorDoVinculo(tarefa.vinculo) : (vinculoInicial ?? '');

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      titulo: bruto['titulo'] ?? '',
      descricao: bruto['descricao'] ?? '',
      prioridade: bruto['prioridade'] || undefined,
      estado: bruto['estado'] || undefined,
      prazo: bruto['prazo'] || null,
      responsavelId: bruto['responsavelId'] || null,
      vinculo: vinculoDoCampo(bruto['vinculo']),
    };
    const validacao = (editando ? atualizarTarefaSchema : criarTarefaSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Tarefa>('PATCH', `/api/tarefas/${tarefa?.id}`, dados)
      : await enviarParaApi<Tarefa>('POST', '/api/tarefas', dados);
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
      roteador.push(`/tarefas/${resultado.dados.id}`);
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
        defaultValue={tarefa?.titulo}
        erro={erros['titulo']}
        maxLength={200}
        placeholder="Ex.: ligar para a Bruna sobre o primeiro pedido"
        required
      />
      <div className={ui.linhaDoFormulario}>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="prioridade">
            Prioridade
          </label>
          <select className={ui.entrada} id="prioridade" name="prioridade" defaultValue={tarefa?.prioridade ?? 'media'}>
            {PRIORIDADES_DA_TAREFA.map((prioridade) => (
              <option key={prioridade} value={prioridade}>
                {ROTULOS_DAS_PRIORIDADES[prioridade]}
              </option>
            ))}
          </select>
          {erros['prioridade'] ? <span className={ui.erroDoCampo}>{erros['prioridade']}</span> : null}
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="estado">
            Estado
          </label>
          <select className={ui.entrada} id="estado" name="estado" defaultValue={tarefa?.estado ?? 'pendente'}>
            {ESTADOS_ABERTOS.map((estado) => (
              <option key={estado} value={estado}>
                {ROTULOS_DOS_ESTADOS[estado]}
              </option>
            ))}
          </select>
          {erros['estado'] ? <span className={ui.erroDoCampo}>{erros['estado']}</span> : null}
        </div>
        <Campo nome="prazo" rotulo="Prazo" type="date" defaultValue={tarefa?.prazo ?? ''} erro={erros['prazo']} />
      </div>
      <div className={ui.linhaDoFormulario}>
        <CampoDoResponsavel
          pessoas={pessoas}
          usuarioId={usuarioId}
          valorInicial={responsavelAtual}
          erro={erros['responsavelId']}
        />
        <CampoDoVinculo
          vinculos={vinculos}
          valorInicial={vinculoAtual}
          erro={erros['vinculo']}
          ajuda="A tarefa aparece também no perfil da consultora ou do potencial."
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
          defaultValue={tarefa?.descricao ?? ''}
          aria-describedby="descricao-aviso"
        />
        <span id="descricao-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erros['descricao'] ? <span className={ui.erroDoCampo}>{erros['descricao']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar tarefa'}
        </button>
      </div>
    </form>
  );
}
