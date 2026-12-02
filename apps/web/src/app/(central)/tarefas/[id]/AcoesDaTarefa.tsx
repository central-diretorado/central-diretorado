'use client';

/**
 * Ações que mudam o andamento da tarefa: concluir (com resultado e data), cancelar e reabrir.
 * Cada uma tem rota própria na API; concluída ou cancelada, a tarefa fica somente leitura até ser reaberta
 * (docs/servicos/execucao.md#tarefas).
 */
import { concluirTarefaSchema, hojeNoFuso, type Tarefa } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi, type ResultadoDaApi } from '../../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../../lib/formulario';

/** "Marcar tarefa, registrar resultado e data" (PDF, tela 07). */
export function ConcluirTarefa({ tarefaId }: { tarefaId: string }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoje = hojeNoFuso();

  async function concluir(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = { resultado: bruto['resultado'] ?? '', concluidaEm: bruto['concluidaEm'] || undefined };
    const validacao = concluirTarefaSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<Tarefa>('POST', `/api/tarefas/${tarefaId}/conclusao`, dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(concluir)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="resultado">
          Resultado
        </label>
        <textarea
          className={ui.entrada}
          id="resultado"
          name="resultado"
          rows={2}
          maxLength={2000}
          placeholder="O que foi feito ou combinado"
          aria-invalid={erros['resultado'] ? true : undefined}
        />
        {erros['resultado'] ? <span className={ui.erroDoCampo}>{erros['resultado']}</span> : null}
      </div>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="concluidaEm"
          rotulo="Concluída em"
          type="date"
          defaultValue={hoje}
          max={hoje}
          erro={erros['concluidaEm']}
        />
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Concluindo…' : 'Concluir tarefa'}
        </button>
      </div>
    </form>
  );
}

/** Botão de uma ação só: confirma (se pedido), chama a API e recarrega a página com o novo estado. */
function useAcaoSimples(executar: () => Promise<ResultadoDaApi<unknown>>, confirmacao?: string) {
  const roteador = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const acionar = aoEvento(async () => {
    if (confirmacao && !window.confirm(confirmacao)) return;
    setErro(null);
    setEnviando(true);
    const resultado = await executar();
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      return;
    }
    roteador.refresh();
  });
  return { erro, enviando, acionar };
}

/** Cancelar tira a tarefa das pendentes sem apagá-la; dá para reabrir depois. */
export function CancelarTarefa({ tarefaId }: { tarefaId: string }) {
  const { erro, enviando, acionar } = useAcaoSimples(
    () => enviarParaApi<Tarefa>('PATCH', `/api/tarefas/${tarefaId}`, { estado: 'cancelada' }),
    'Cancelar esta tarefa? Ela sai das pendentes e pode ser reaberta depois.',
  );
  return (
    <div className={ui.acoes}>
      <button className={ui.botaoPerigo} type="button" onClick={acionar} disabled={enviando}>
        {enviando ? 'Cancelando…' : 'Cancelar tarefa'}
      </button>
      {erro ? (
        <span className={ui.erroDoCampo} role="alert">
          {erro}
        </span>
      ) : null}
    </div>
  );
}

/** Reabrir volta a tarefa para "pendente" e limpa resultado e data (o histórico guarda os anteriores). */
export function ReabrirTarefa({ tarefaId }: { tarefaId: string }) {
  const { erro, enviando, acionar } = useAcaoSimples(() =>
    enviarParaApi<Tarefa>('POST', `/api/tarefas/${tarefaId}/reabertura`),
  );
  return (
    <div className={ui.acoes}>
      <button className={ui.botaoSecundario} type="button" onClick={acionar} disabled={enviando}>
        {enviando ? 'Reabrindo…' : 'Reabrir tarefa'}
      </button>
      {erro ? (
        <span className={ui.erroDoCampo} role="alert">
          {erro}
        </span>
      ) : null}
    </div>
  );
}
