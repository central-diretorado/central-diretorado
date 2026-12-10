'use client';

/**
 * Formulário do plano individual. Na criação, escolhe a consultora e a trilha: as etapas da trilha são COPIADAS
 * para o plano. Na edição, muda só objetivo, início, prazo e observações (as etapas têm tela própria).
 * Valida no navegador com o MESMO schema da API.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  atualizarPlanoSchema,
  criarPlanoSchema,
  hojeNoFuso,
  type PlanoIndividual,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

export interface OpcaoDoPlano {
  id: string;
  nome: string;
}

interface Propriedades {
  plano?: PlanoIndividual;
  /** Só na criação. */
  consultoras?: readonly OpcaoDoPlano[];
  trilhas?: readonly OpcaoDoPlano[];
  consultoraInicial?: string;
  trilhaInicial?: string;
}

function Selecao({
  nome,
  rotulo,
  opcoes,
  inicial,
  vazio,
  erro,
}: {
  nome: string;
  rotulo: string;
  opcoes: readonly OpcaoDoPlano[];
  inicial: string;
  vazio: string;
  erro: string | undefined;
}) {
  return (
    <div className={ui.campo}>
      <label className={ui.rotulo} htmlFor={nome}>
        {rotulo}
      </label>
      <select
        className={ui.entrada}
        id={nome}
        name={nome}
        defaultValue={inicial}
        required
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? `${nome}-erro` : undefined}
      >
        <option value="" disabled>
          {vazio}
        </option>
        {opcoes.map((opcao) => (
          <option key={opcao.id} value={opcao.id}>
            {opcao.nome}
          </option>
        ))}
      </select>
      {erro ? (
        <span className={ui.erroDoCampo} id={`${nome}-erro`} role="alert">
          {erro}
        </span>
      ) : null}
    </div>
  );
}

export function FormularioPlano({
  plano,
  consultoras = [],
  trilhas = [],
  consultoraInicial,
  trilhaInicial,
}: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(plano);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const comuns = {
      objetivo: bruto['objetivo'] ?? '',
      // Início vazio na criação vale hoje (a API decide); na edição, o início é obrigatório.
      inicio: bruto['inicio'] ? bruto['inicio'] : undefined,
      prazo: bruto['prazo'] ? bruto['prazo'] : null,
      observacoes: bruto['observacoes'] ?? '',
    };
    const validacao = editando
      ? atualizarPlanoSchema.safeParse(comuns)
      : criarPlanoSchema.safeParse({
          ...comuns,
          consultoraId: bruto['consultoraId'] ?? '',
          trilhaId: bruto['trilhaId'] ?? '',
        });
    if (!validacao.success) {
      const porCampo = Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]));
      // Seleção vazia: o schema de ID diria "Identificador inválido.", que não explica nada a quem não escolheu.
      if (!editando && !bruto['consultoraId']) porCampo['consultoraId'] = 'Escolha a consultora.';
      if (!editando && !bruto['trilhaId']) porCampo['trilhaId'] = 'Escolha a trilha.';
      setErros(porCampo);
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<PlanoIndividual>('PATCH', `/api/trilhas/planos/${plano?.id}`, validacao.data)
      : await enviarParaApi<PlanoIndividual>('POST', '/api/trilhas/planos', validacao.data);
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
      roteador.push(`/trilhas/planos/${resultado.dados.id}`);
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
      {editando ? null : (
        <div className={ui.linhaDoFormulario}>
          <Selecao
            nome="consultoraId"
            rotulo="Consultora"
            opcoes={consultoras}
            inicial={consultoraInicial ?? ''}
            vazio="Escolha a consultora"
            erro={erros['consultoraId']}
          />
          <Selecao
            nome="trilhaId"
            rotulo="Trilha"
            opcoes={trilhas}
            inicial={trilhaInicial ?? ''}
            vazio="Escolha a trilha"
            erro={erros['trilhaId']}
          />
        </div>
      )}
      <Campo
        nome="objetivo"
        rotulo="Objetivo"
        defaultValue={plano?.objetivo ?? ''}
        erro={erros['objetivo']}
        maxLength={200}
        placeholder="Ex.: Qualificação até dezembro"
      />
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="inicio"
          rotulo="Início"
          type="date"
          defaultValue={plano?.inicio ?? hojeNoFuso()}
          erro={erros['inicio']}
          required={editando}
        />
        <Campo
          nome="prazo"
          rotulo="Prazo"
          type="date"
          defaultValue={plano?.prazo ?? ''}
          erro={erros['prazo']}
          ajuda="Opcional."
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
          defaultValue={plano?.observacoes ?? ''}
          aria-describedby="observacoes-aviso"
        />
        <span id="observacoes-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
        {erros['observacoes'] ? <span className={ui.erroDoCampo}>{erros['observacoes']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar plano'}
        </button>
      </div>
    </form>
  );
}
