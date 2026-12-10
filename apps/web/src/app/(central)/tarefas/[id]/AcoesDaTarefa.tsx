'use client';

/**
 * Ações que mudam o andamento da tarefa: concluir (com resultado e data), cancelar e reabrir.
 * Cada uma tem rota própria na API; concluída ou cancelada, a tarefa fica somente leitura até ser reaberta
 * (docs/servicos/execucao.md#tarefas).
 */
import { AVISO_DE_DADOS_SENSIVEIS, concluirTarefaSchema, hojeNoFuso, type Tarefa } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BotaoDeAcao } from '../../../../componentes/BotaoDeAcao';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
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
          aria-describedby="resultado-aviso"
        />
        <span id="resultado-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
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

/** Cancelar tira a tarefa das pendentes sem apagá-la; dá para reabrir depois. */
export function CancelarTarefa({ tarefaId }: { tarefaId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Cancelar tarefa"
      rotuloEnviando="Cancelando…"
      confirmacao="Cancelar esta tarefa? Ela sai das pendentes e pode ser reaberta depois."
      executar={() => enviarParaApi<Tarefa>('PATCH', `/api/tarefas/${tarefaId}`, { estado: 'cancelada' })}
    />
  );
}

/** Reabrir volta a tarefa para "pendente" e limpa resultado e data (o histórico guarda os anteriores). */
export function ReabrirTarefa({ tarefaId }: { tarefaId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Reabrir tarefa"
      rotuloEnviando="Reabrindo…"
      executar={() => enviarParaApi<Tarefa>('POST', `/api/tarefas/${tarefaId}/reabertura`)}
    />
  );
}
