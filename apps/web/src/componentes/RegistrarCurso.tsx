'use client';

/**
 * Marca o status de UM curso para UMA consultora (tela 09): sem registro, não realizado ou concluído, com data e
 * observações. Usado na página do curso (uma linha por consultora) e no perfil da consultora (uma linha por
 * curso). Marcar uma consultora não altera as outras: cada uma tem o próprio registro.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  hojeNoFuso,
  registrarCursoSchema,
  ROTULOS_DOS_STATUS_DO_CURSO,
  STATUS_DO_CURSO,
  type RegistroDeCurso,
  type StatusDoCurso,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { enviarParaApi } from '../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../lib/formulario';
import ui from './ui.module.css';

interface Propriedades {
  cursoId: string;
  consultoraId: string;
  registro: RegistroDeCurso | undefined;
  /** Quem ou o quê está sendo marcado (nome da consultora ou título do curso), para o leitor de tela. */
  descricao: string;
}

export function RegistrarCurso({ cursoId, consultoraId, registro, descricao }: Propriedades) {
  const roteador = useRouter();
  const [status, setStatus] = useState<StatusDoCurso>(registro?.status ?? 'sem_registro');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoje = hojeNoFuso();
  // IDs únicos na página: há um formulário por linha.
  const id = (campo: string) => `${campo}-${cursoId}-${consultoraId}`;

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      status: bruto['status'] ?? '',
      concluidoEm: bruto['status'] === 'concluido' ? bruto['concluidoEm'] || undefined : undefined,
      observacoes: bruto['observacoes'] ?? '',
    };
    const validacao = registrarCursoSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<RegistroDeCurso>(
      'PUT',
      `/api/cursos/${cursoId}/registros/${consultoraId}`,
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
    <details>
      <summary className={ui.linkDeAcao}>
        Marcar<span className="somente-leitor-de-tela"> {descricao}</span>
      </summary>
      <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
        {erro ? (
          <div className={ui.alertaErro} role="alert">
            {erro}
          </div>
        ) : null}
        <div className={ui.linhaDoFormulario}>
          <div className={ui.campo}>
            <label className={ui.rotulo} htmlFor={id('status')}>
              Status
            </label>
            <select
              className={ui.entrada}
              id={id('status')}
              name="status"
              value={status}
              onChange={(evento) => setStatus(evento.target.value as StatusDoCurso)}
            >
              {STATUS_DO_CURSO.map((valor) => (
                <option key={valor} value={valor}>
                  {ROTULOS_DOS_STATUS_DO_CURSO[valor]}
                </option>
              ))}
            </select>
          </div>
          {status === 'concluido' ? (
            <div className={ui.campo}>
              <label className={ui.rotulo} htmlFor={id('concluidoEm')}>
                Concluído em
              </label>
              <input
                className={ui.entrada}
                id={id('concluidoEm')}
                name="concluidoEm"
                type="date"
                defaultValue={registro?.concluidoEm ?? hoje}
                max={hoje}
                aria-invalid={erros['concluidoEm'] ? true : undefined}
              />
              {erros['concluidoEm'] ? (
                <span className={ui.erroDoCampo} role="alert">
                  {erros['concluidoEm']}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor={id('observacoes')}>
            Observações
          </label>
          <textarea
            className={ui.entrada}
            id={id('observacoes')}
            name="observacoes"
            rows={2}
            maxLength={1000}
            defaultValue={registro?.observacoes ?? ''}
            aria-invalid={erros['observacoes'] ? true : undefined}
            aria-describedby={id('observacoes-aviso')}
          />
          <span id={id('observacoes-aviso')} className={ui.ajuda}>
            {AVISO_DE_DADOS_SENSIVEIS}
          </span>
          {erros['observacoes'] ? (
            <span className={ui.erroDoCampo} role="alert">
              {erros['observacoes']}
            </span>
          ) : null}
        </div>
        <div className={ui.acoes}>
          <button className={ui.botao} type="submit" disabled={enviando}>
            {enviando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </details>
  );
}
