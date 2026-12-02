'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../componentes/Campo';
import ui from '../../componentes/ui.module.css';
import { authCliente, mensagemDoErroDeAuth } from '../../lib/auth-cliente';
import { destinoSeguro } from '../../lib/destino-seguro';
import { aoEvento, textoDoFormulario } from '../../lib/formulario';

export function FormularioEntrar() {
  const roteador = useRouter();
  const parametros = useSearchParams();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    setEnviando(true);
    setErro(null);
    const { error } = await authCliente.signIn.email({
      email: textoDoFormulario(dados, 'email'),
      password: textoDoFormulario(dados, 'senha'),
    });
    setEnviando(false);
    if (error) {
      setErro(mensagemDoErroDeAuth(error));
      return;
    }
    // Só volta para caminhos internos (evita "open redirect" via ?voltar=https://site-falso).
    roteador.replace(destinoSeguro(parametros.get('voltar')));
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(entrar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <Campo nome="email" rotulo="E-mail" type="email" autoComplete="username" required />
      <Campo nome="senha" rotulo="Senha" type="password" autoComplete="current-password" required />
      <button className={ui.botao} type="submit" disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
      <p className={ui.ajuda}>
        Esqueceu a senha? Peça à diretora ou à administração da unidade um novo link de acesso.
      </p>
    </form>
  );
}
