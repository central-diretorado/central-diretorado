'use client';

/**
 * Formulário de potencial (cadastrar e editar). Valida no navegador com o MESMO schema da API
 * (@central/contratos); a API valida de novo e a regra que vale é a dela.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  ETAPAS_EDITAVEIS,
  ETAPAS_EM_ANDAMENTO,
  ROTULOS_DAS_ETAPAS,
  atualizarPotencialSchema,
  criarPotencialSchema,
  type Potencial,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import { CampoDeTelefone } from '../../../componentes/CampoDeTelefone';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';
import { dadosDoFormularioDePotencial } from '../../../lib/potenciais';

interface Propriedades {
  potencial?: Potencial;
  opcoesDeIniciadora: { id: string; nome: string }[];
}

export function FormularioPotencial({ potencial, opcoesDeIniciadora }: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(potencial);
  const etapas = editando ? ETAPAS_EDITAVEIS : ETAPAS_EM_ANDAMENTO;

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    // O checkbox de maioridade vira booleano aqui, antes da validação (só no cadastro).
    const dados = dadosDoFormularioDePotencial(camposDoFormulario(evento.currentTarget), editando);
    const validacao = (editando ? atualizarPotencialSchema : criarPotencialSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Potencial>('PATCH', `/api/potenciais/${potencial?.id}`, dados)
      : await enviarParaApi<Potencial>('POST', '/api/potenciais', dados);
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
      roteador.push(`/potenciais/${resultado.dados.id}`);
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
      <div className={ui.linhaDoFormulario}>
        <Campo nome="nome" rotulo="Nome" defaultValue={potencial?.nome} erro={erros['nome']} maxLength={120} required />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="etapa">
            Etapa
          </label>
          <select className={ui.entrada} id="etapa" name="etapa" defaultValue={potencial?.etapa ?? 'novo_contato'}>
            {etapas.map((etapa) => (
              <option key={etapa} value={etapa}>
                {ROTULOS_DAS_ETAPAS[etapa]}
              </option>
            ))}
          </select>
          {erros['etapa'] ? <span className={ui.erroDoCampo}>{erros['etapa']}</span> : null}
        </div>
      </div>
      <div className={ui.linhaDoFormulario}>
        <CampoDeTelefone
          nome="telefone"
          rotulo="Telefone"
          valorInicial={potencial?.telefone}
          erro={erros['telefone']}
        />
        <Campo
          nome="email"
          rotulo="E-mail"
          type="email"
          defaultValue={potencial?.email ?? ''}
          erro={erros['email']}
          maxLength={254}
        />
      </div>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="proximaAcao"
          rotulo="Próxima ação"
          defaultValue={potencial?.proximaAcao ?? ''}
          erro={erros['proximaAcao']}
          maxLength={200}
          placeholder="Ex.: agendar apresentação"
        />
        <Campo
          nome="proximoContatoEm"
          rotulo="Próximo contato"
          type="date"
          defaultValue={potencial?.proximoContatoEm ?? ''}
          erro={erros['proximoContatoEm']}
        />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="iniciadoraId">
            Quem trouxe
          </label>
          <select
            className={ui.entrada}
            id="iniciadoraId"
            name="iniciadoraId"
            defaultValue={potencial?.iniciadora?.id ?? ''}
            aria-invalid={erros['iniciadoraId'] ? true : undefined}
          >
            <option value="">Ninguém registrado</option>
            {opcoesDeIniciadora.map((opcao) => (
              <option key={opcao.id} value={opcao.id}>
                {opcao.nome}
              </option>
            ))}
          </select>
          <span className={ui.ajuda}>Vira a iniciadora quando o início for confirmado.</span>
          {erros['iniciadoraId'] ? <span className={ui.erroDoCampo}>{erros['iniciadoraId']}</span> : null}
        </div>
      </div>
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="observacoes">
          Observações
        </label>
        <textarea
          className={ui.entrada}
          id="observacoes"
          name="observacoes"
          rows={3}
          maxLength={2000}
          defaultValue={potencial?.observacoes ?? ''}
          aria-describedby="observacoes-aviso"
        />
        <span id="observacoes-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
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
            Confirmo que a pessoa tem 18 anos ou mais
          </label>
          {erros['maioridadeConfirmada'] ? (
            <span id="maioridadeConfirmada-erro" className={ui.erroDoCampo} role="alert">
              {erros['maioridadeConfirmada']}
            </span>
          ) : (
            <span id="maioridadeConfirmada-ajuda" className={ui.ajuda}>
              Menores de 18 anos não são cadastrados. Não é preciso informar a data de nascimento.
            </span>
          )}
        </div>
      )}
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Cadastrar potencial'}
        </button>
      </div>
    </form>
  );
}
