'use client';

import { senhaSchema } from '@central/contratos';
import Link from 'next/link';
import { useState } from 'react';
import { Campo } from '../../componentes/Campo';
import ui from '../../componentes/ui.module.css';
import { authCliente, mensagemDoErroDeAuth } from '../../lib/auth-cliente';
import { aoEvento, textoDoFormulario } from '../../lib/formulario';

export function FormularioDefinirSenha({ token }: { token: string }) {
  const [erro, setErro] = useState<string | null>(null);
  const [erroDaSenha, setErroDaSenha] = useState<string | undefined>();
  const [concluido, setConcluido] = useState(false);
  const [enviando, setEnviando] = useState(false);

  if (!token) {
    return <div className={ui.alertaErro}>Link inválido. Peça um novo link à diretora ou à administração.</div>;
  }
  if (concluido) {
    return (
      <div className={ui.formulario}>
        <div className={ui.alertaSucesso} role="status">
          Senha definida. Por segurança, outras sessões abertas foram encerradas.
        </div>
        <Link className={ui.botao} href="/entrar">
          Entrar
        </Link>
      </div>
    );
  }

  async function definir(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    const senha = textoDoFormulario(dados, 'senha');
    const confirmacao = textoDoFormulario(dados, 'confirmacao');
    const validacao = senhaSchema.safeParse(senha);
    if (!validacao.success) {
      setErroDaSenha(validacao.error.issues[0]?.message);
      return;
    }
    if (senha !== confirmacao) {
      setErroDaSenha('As senhas não conferem.');
      return;
    }
    setErroDaSenha(undefined);
    setEnviando(true);
    const { error } = await authCliente.resetPassword({ newPassword: senha, token });
    setEnviando(false);
    if (error) setErro(mensagemDoErroDeAuth(error));
    else setConcluido(true);
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(definir)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <Campo nome="senha" rotulo="Nova senha" type="password" autoComplete="new-password" erro={erroDaSenha} required />
      <Campo nome="confirmacao" rotulo="Repita a senha" type="password" autoComplete="new-password" required />
      <button className={ui.botao} type="submit" disabled={enviando}>
        {enviando ? 'Salvando…' : 'Definir senha'}
      </button>
    </form>
  );
}
