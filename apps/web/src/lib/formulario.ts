/**
 * Leitura segura de campos de formulário. `FormData.get` devolve texto OU arquivo; aqui só aceitamos
 * texto (um campo de texto adulterado para enviar arquivo vira string vazia, e a validação recusa).
 */
export function textoDoFormulario(dados: FormData, nome: string): string {
  const valor = dados.get(nome);
  return typeof valor === 'string' ? valor : '';
}

/** Todos os campos de texto do formulário como objeto (arquivos são ignorados). */
export function camposDoFormulario(formulario: HTMLFormElement): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const [nome, valor] of new FormData(formulario)) {
    if (typeof valor === 'string') campos[nome] = valor;
  }
  return campos;
}

/**
 * Para usar função assíncrona em evento do React (onSubmit, onClick) sem promessa solta:
 * erros inesperados vão para o console em vez de virar rejeição não tratada.
 */
export function aoEvento<E>(acao: (evento: E) => Promise<void>): (evento: E) => void {
  return (evento) => {
    acao(evento).catch((erro: unknown) => {
      console.error('Falha inesperada na ação da tela', erro);
    });
  };
}
