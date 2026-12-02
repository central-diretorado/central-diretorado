import ui from './ui.module.css';

interface PropriedadesDoCampo extends React.InputHTMLAttributes<HTMLInputElement> {
  nome: string;
  rotulo: string;
  erro?: string | undefined;
  ajuda?: string;
}

/** Campo de formulário acessível: rótulo ligado, erro anunciado e marcado com aria-invalid. */
export function Campo({ nome, rotulo, erro, ajuda, ...resto }: PropriedadesDoCampo) {
  const idDescricao = erro ? `${nome}-erro` : ajuda ? `${nome}-ajuda` : undefined;
  return (
    <div className={ui.campo}>
      <label className={ui.rotulo} htmlFor={nome}>
        {rotulo}
      </label>
      <input
        id={nome}
        name={nome}
        className={ui.entrada}
        aria-invalid={erro ? true : undefined}
        aria-describedby={idDescricao}
        {...resto}
      />
      {erro ? (
        <span id={`${nome}-erro`} className={ui.erroDoCampo} role="alert">
          {erro}
        </span>
      ) : ajuda ? (
        <span id={`${nome}-ajuda`} className={ui.ajuda}>
          {ajuda}
        </span>
      ) : null}
    </div>
  );
}
