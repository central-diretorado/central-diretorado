import estilos from '../app/acesso.module.css';

/** Moldura das telas públicas: marca à esquerda (como no protótipo), conteúdo à direita. */
export function TelaDeAcesso({ children }: { children: React.ReactNode }) {
  return (
    <div className={estilos.pagina}>
      <aside className={estilos.marca} aria-label="Central do Diretorado">
        <span className={estilos.marcaPequena}>CENTRAL DO DIRETORADO</span>
        <h1 className={estilos.marcaTitulo}>Um só lugar para liderar a unidade.</h1>
        <p className={estilos.marcaTexto}>Gestão da equipe, execução diária e desenvolvimento das consultoras.</p>
      </aside>
      <main className={estilos.conteudo}>
        <div className={estilos.painel}>{children}</div>
      </main>
    </div>
  );
}
