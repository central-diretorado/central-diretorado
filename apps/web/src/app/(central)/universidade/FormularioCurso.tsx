'use client';

/**
 * Formulário de curso (criar e editar). Valida no navegador com o MESMO schema da API (@central/contratos); a API
 * valida de novo e a regra que vale é a dela (título único na unidade, arquivados inclusive).
 */
import {
  atualizarCursoSchema,
  CATEGORIAS_DE_CURSO,
  criarCursoSchema,
  ROTULOS_DAS_CATEGORIAS,
  type Curso,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

export function FormularioCurso({ curso }: { curso?: Curso }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(curso);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = { titulo: bruto['titulo'] ?? '', categoria: bruto['categoria'] ?? '' };
    const validacao = (editando ? atualizarCursoSchema : criarCursoSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Curso>('PATCH', `/api/cursos/${curso?.id}`, dados)
      : await enviarParaApi<Curso>('POST', '/api/cursos', dados);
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
      roteador.push(`/universidade/${resultado.dados.id}`);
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
        defaultValue={curso?.titulo}
        erro={erros['titulo']}
        maxLength={200}
        placeholder="Ex.: Atendimento pelo celular"
        required
      />
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="categoria">
          Categoria
        </label>
        <select
          className={ui.entrada}
          id="categoria"
          name="categoria"
          defaultValue={curso?.categoria ?? ''}
          aria-invalid={erros['categoria'] ? true : undefined}
          required
        >
          <option value="" disabled>
            Escolha a categoria
          </option>
          {CATEGORIAS_DE_CURSO.map((categoria) => (
            <option key={categoria} value={categoria}>
              {ROTULOS_DAS_CATEGORIAS[categoria]}
            </option>
          ))}
        </select>
        {erros['categoria'] ? (
          <span className={ui.erroDoCampo} role="alert">
            {erros['categoria']}
          </span>
        ) : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Criar curso'}
        </button>
      </div>
    </form>
  );
}
