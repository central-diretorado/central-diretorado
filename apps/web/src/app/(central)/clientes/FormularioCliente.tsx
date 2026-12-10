'use client';

/**
 * Formulário da ficha da cliente (cadastrar e editar). Valida no navegador com o MESMO schema da API
 * (@central/contratos); a API valida de novo e a regra que vale é a dela.
 *
 * A ficha não tem campo de texto livre (LGPD, D5): só opções fechadas, sem dado de saúde. O canal preferido não
 * autoriza ofertas; o consentimento fica num bloco à parte, na ficha já cadastrada.
 */
import {
  CANAIS_DA_CLIENTE,
  NECESSIDADES_DA_PELE,
  PRODUTOS_DE_INTERESSE,
  ROTULOS_DAS_NECESSIDADES_DA_PELE,
  ROTULOS_DOS_CANAIS_DA_CLIENTE,
  ROTULOS_DOS_PRODUTOS_DE_INTERESSE,
  ROTULOS_DOS_TIPOS_DE_PELE,
  TIPOS_DE_PELE,
  atualizarClienteSchema,
  criarClienteSchema,
  type Cliente,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { dadosDoFormularioDeCliente } from '../../../lib/clientes';
import { aoEvento } from '../../../lib/formulario';

export function FormularioCliente({ cliente }: { cliente?: Cliente }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(cliente);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setSalvo(false);
    const dados = dadosDoFormularioDeCliente(new FormData(evento.currentTarget), editando);
    const validacao = (editando ? atualizarClienteSchema : criarClienteSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Cliente>('PATCH', `/api/clientes/${cliente?.id}`, dados)
      : await enviarParaApi<Cliente>('POST', '/api/clientes', dados);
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
      roteador.push(`/clientes/${resultado.dados.id}`);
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
      <Campo nome="nome" rotulo="Nome" defaultValue={cliente?.nome} erro={erros['nome']} maxLength={120} required />
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="telefone"
          rotulo="Telefone"
          type="tel"
          defaultValue={cliente?.telefone ?? ''}
          erro={erros['telefone']}
          maxLength={20}
        />
        <Campo
          nome="email"
          rotulo="E-mail"
          type="email"
          defaultValue={cliente?.email ?? ''}
          erro={erros['email']}
          maxLength={254}
        />
      </div>
      <div className={ui.linhaDoFormulario}>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="tipoDePele">
            Tipo de pele
          </label>
          <select className={ui.entrada} id="tipoDePele" name="tipoDePele" defaultValue={cliente?.tipoDePele ?? ''}>
            <option value="">Não informado</option>
            {TIPOS_DE_PELE.map((tipo) => (
              <option key={tipo} value={tipo}>
                {ROTULOS_DOS_TIPOS_DE_PELE[tipo]}
              </option>
            ))}
          </select>
          {erros['tipoDePele'] ? <span className={ui.erroDoCampo}>{erros['tipoDePele']}</span> : null}
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="canalPreferido">
            Canal preferido
          </label>
          <select
            className={ui.entrada}
            id="canalPreferido"
            name="canalPreferido"
            defaultValue={cliente?.canalPreferido ?? ''}
            aria-describedby="canalPreferido-ajuda"
          >
            <option value="">Não informado</option>
            {CANAIS_DA_CLIENTE.map((canal) => (
              <option key={canal} value={canal}>
                {ROTULOS_DOS_CANAIS_DA_CLIENTE[canal]}
              </option>
            ))}
          </select>
          <span id="canalPreferido-ajuda" className={ui.ajuda}>
            Para o atendimento e o pós-venda. Não autoriza ofertas.
          </span>
        </div>
      </div>
      <div className={ui.linhaDoFormulario}>
        <fieldset className={ui.grupoDeOpcoes}>
          <legend className={ui.rotulo}>Necessidades da pele</legend>
          {NECESSIDADES_DA_PELE.map((necessidade) => (
            <label key={necessidade}>
              <input
                type="checkbox"
                name="necessidades"
                value={necessidade}
                defaultChecked={cliente?.necessidades.includes(necessidade)}
              />{' '}
              {ROTULOS_DAS_NECESSIDADES_DA_PELE[necessidade]}
            </label>
          ))}
          {erros['necessidades'] ? <span className={ui.erroDoCampo}>{erros['necessidades']}</span> : null}
        </fieldset>
        <fieldset className={ui.grupoDeOpcoes}>
          <legend className={ui.rotulo}>Produtos de interesse</legend>
          {PRODUTOS_DE_INTERESSE.map((produto) => (
            <label key={produto}>
              <input
                type="checkbox"
                name="interesses"
                value={produto}
                defaultChecked={cliente?.interesses.includes(produto)}
              />{' '}
              {ROTULOS_DOS_PRODUTOS_DE_INTERESSE[produto]}
            </label>
          ))}
          {erros['interesses'] ? <span className={ui.erroDoCampo}>{erros['interesses']}</span> : null}
        </fieldset>
      </div>
      {editando ? null : (
        <div className={ui.campo}>
          <label className={ui.confirmacao} htmlFor="maioridadeConfirmada">
            <input
              type="checkbox"
              id="maioridadeConfirmada"
              name="maioridadeConfirmada"
              required
              aria-invalid={erros['maioridadeConfirmada'] ? true : undefined}
              aria-describedby={
                erros['maioridadeConfirmada'] ? 'maioridadeConfirmada-erro' : 'maioridadeConfirmada-ajuda'
              }
            />
            Confirmo que a cliente tem 18 anos ou mais
          </label>
          {erros['maioridadeConfirmada'] ? (
            <span id="maioridadeConfirmada-erro" className={ui.erroDoCampo} role="alert">
              {erros['maioridadeConfirmada']}
            </span>
          ) : (
            <span id="maioridadeConfirmada-ajuda" className={ui.ajuda}>
              Menores de 18 anos não são cadastradas. Não é preciso informar a data de nascimento.
            </span>
          )}
        </div>
      )}
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Cadastrar cliente'}
        </button>
      </div>
    </form>
  );
}
