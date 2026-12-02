'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { emailSchema } from '@central/contratos';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { authCliente } from '../../../lib/auth-cliente';
import { aoEvento, textoDoFormulario } from '../../../lib/formulario';

function linkDoConvite(conviteId: string): string {
  return new URL(`/convite/${conviteId}`, window.location.origin).toString();
}

export function FormularioConvite({
  unidadeId,
  podeConvidarDiretora,
}: {
  unidadeId: string;
  podeConvidarDiretora: boolean;
}) {
  const roteador = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [erroDoEmail, setErroDoEmail] = useState<string | undefined>();
  const [link, setLink] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function convidar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const dados = new FormData(formulario);
    const email = emailSchema.safeParse(textoDoFormulario(dados, 'email').trim().toLowerCase());
    if (!email.success) {
      setErroDoEmail(email.error.issues[0]?.message);
      return;
    }
    const papel = (textoDoFormulario(dados, 'papel') || 'consultora') as 'consultora' | 'administrador' | 'diretora';
    setErroDoEmail(undefined);
    setErro(null);
    setLink(null);
    setEnviando(true);
    const { data, error } = await authCliente.organization.inviteMember({
      email: email.data,
      role: papel,
      organizationId: unidadeId,
      resend: true,
    });
    setEnviando(false);
    if (error || !data) {
      setErro(
        error?.status === 403
          ? 'Seu papel não permite convidar com esse papel.'
          : error?.message && error.status && error.status < 500
            ? error.message
            : 'Não foi possível criar o convite.',
      );
      return;
    }
    formulario.reset();
    setLink(linkDoConvite(data.id));
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(convidar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {link ? (
        <div className={ui.alertaSucesso} role="status">
          Convite criado (vale 3 dias). Envie este link somente para a pessoa convidada:
          <br />
          <code>{link}</code>
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <Campo nome="email" rotulo="E-mail da pessoa" type="email" erro={erroDoEmail} required />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="papel">
            Papel
          </label>
          <select className={ui.entrada} id="papel" name="papel" defaultValue="consultora">
            <option value="consultora">Consultora</option>
            <option value="administrador">Administrador(a)</option>
            {podeConvidarDiretora ? <option value="diretora">Diretora</option> : null}
          </select>
        </div>
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Criando…' : 'Criar convite'}
        </button>
      </div>
    </form>
  );
}

export function AcoesDoConvite({ conviteId, podeCancelar }: { conviteId: string; podeCancelar: boolean }) {
  const roteador = useRouter();
  const [copiado, setCopiado] = useState(false);
  return (
    <span className={ui.acoes}>
      <button
        className={ui.botaoSecundario}
        type="button"
        onClick={aoEvento(async () => {
          await navigator.clipboard.writeText(linkDoConvite(conviteId));
          setCopiado(true);
        })}
      >
        {copiado ? 'Link copiado' : 'Copiar link'}
      </button>
      {podeCancelar ? (
        <button
          className={ui.botaoPerigo}
          type="button"
          onClick={aoEvento(async () => {
            await authCliente.organization.cancelInvitation({ invitationId: conviteId });
            roteador.refresh();
          })}
        >
          Cancelar
        </button>
      ) : null}
    </span>
  );
}

export function AcoesDoMembro({ membroId, unidadeId, nome }: { membroId: string; unidadeId: string; nome: string }) {
  const roteador = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <span className={ui.acoes}>
      {erro ? <span className={ui.erroDoCampo}>{erro}</span> : null}
      <button
        className={ui.botaoPerigo}
        type="button"
        onClick={aoEvento(async () => {
          if (!window.confirm(`Remover o acesso de ${nome} a esta unidade? A sessão dela perde o acesso na hora.`))
            return;
          const { error } = await authCliente.organization.removeMember({
            memberIdOrEmail: membroId,
            organizationId: unidadeId,
          });
          if (error) setErro('Não foi possível remover.');
          else roteador.refresh();
        })}
      >
        Remover acesso
      </button>
    </span>
  );
}
