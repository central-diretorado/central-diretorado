'use client';

/**
 * Aceite de convite (fluxo em docs/servicos/identidade.md):
 *   sem conta: cadastro por convite (POST /api/convites/:id/cadastro) -> entrar -> aceitar
 *   com conta: entrar -> aceitar
 * O e-mail não é digitado no cadastro: a API usa o e-mail do convite.
 */
import { cadastroPorConviteSchema, type ResultadoCadastroPorConvite } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { authCliente, mensagemDoErroDeAuth } from '../../../lib/auth-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

type Modo = 'criar-conta' | 'ja-tenho-conta';

export function AceitarConvite({ conviteId }: { conviteId: string }) {
  const roteador = useRouter();
  const [modo, setModo] = useState<Modo>('criar-conta');
  const [erro, setErro] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function entrarEAceitar(email: string, senha: string): Promise<boolean> {
    const login = await authCliente.signIn.email({ email, password: senha });
    if (login.error) {
      setErro(mensagemDoErroDeAuth(login.error));
      return false;
    }
    const aceite = await authCliente.organization.acceptInvitation({ invitationId: conviteId });
    if (aceite.error) {
      setErro(
        aceite.error.status === 403
          ? 'Este convite foi enviado para outro e-mail. Entre com a conta do e-mail convidado.'
          : 'Convite inválido ou expirado. Peça um novo convite.',
      );
      return false;
    }
    return true;
  }

  async function enviar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = camposDoFormulario(evento.currentTarget);
    setErro(null);
    setErros({});
    setEnviando(true);
    try {
      if (modo === 'criar-conta') {
        const validacao = cadastroPorConviteSchema.safeParse({ nome: dados['nome'], senha: dados['senha'] });
        if (!validacao.success) {
          setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0]), i.message])));
          return;
        }
        const cadastro = await enviarParaApi<ResultadoCadastroPorConvite>(
          'POST',
          `/api/convites/${encodeURIComponent(conviteId)}/cadastro`,
          validacao.data,
        );
        if (!cadastro.ok) {
          if (cadastro.status === 409) setModo('ja-tenho-conta');
          setErro(cadastro.mensagem);
          setErros(cadastro.erros);
          return;
        }
        if (await entrarEAceitar(cadastro.dados.email, validacao.data.senha)) roteador.replace('/');
      } else if (await entrarEAceitar(dados['email'] ?? '', dados['senha'] ?? '')) {
        roteador.replace('/');
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(enviar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {modo === 'criar-conta' ? (
        <>
          <Campo nome="nome" rotulo="Seu nome" autoComplete="name" erro={erros['nome']} required />
          <Campo
            nome="senha"
            rotulo="Crie uma senha"
            type="password"
            autoComplete="new-password"
            ajuda="Pelo menos 12 caracteres."
            erro={erros['senha']}
            required
          />
        </>
      ) : (
        <>
          <Campo nome="email" rotulo="E-mail" type="email" autoComplete="username" required />
          <Campo nome="senha" rotulo="Senha" type="password" autoComplete="current-password" required />
        </>
      )}
      <button className={ui.botao} type="submit" disabled={enviando}>
        {enviando ? 'Aguarde…' : modo === 'criar-conta' ? 'Criar conta e entrar' : 'Entrar e aceitar'}
      </button>
      <button
        className={ui.botaoSecundario}
        type="button"
        onClick={() => {
          setErro(null);
          setModo(modo === 'criar-conta' ? 'ja-tenho-conta' : 'criar-conta');
        }}
      >
        {modo === 'criar-conta' ? 'Já tenho conta' : 'Ainda não tenho conta'}
      </button>
    </form>
  );
}
