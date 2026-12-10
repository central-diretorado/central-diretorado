'use client';

/**
 * Formulário de consultora (criar e editar). Valida no navegador com o MESMO schema da API
 * (pacote @central/contratos) para dar retorno imediato; a API valida de novo (a regra que vale é a dela).
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  atualizarConsultoraSchema,
  criarConsultoraSchema,
  type Consultora,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import { CampoDeTelefone } from '../../../componentes/CampoDeTelefone';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';

interface Propriedades {
  consultora?: Consultora;
  opcoesDeIniciadora: { id: string; nome: string }[];
}

export function FormularioConsultora({ consultora, opcoesDeIniciadora }: Propriedades) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(consultora);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      nome: bruto['nome'] ?? '',
      codigoMk: bruto['codigoMk'] || null,
      telefone: bruto['telefone'] ?? '',
      email: bruto['email'] ?? '',
      dataInicio: bruto['dataInicio'] || null,
      iniciadoraId: bruto['iniciadoraId'] || null,
      statusOficial: bruto['statusOficial'] ?? '',
      observacoes: bruto['observacoes'] ?? '',
    };
    const validacao = (editando ? atualizarConsultoraSchema : criarConsultoraSchema).safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = editando
      ? await enviarParaApi<Consultora>('PATCH', `/api/consultoras/${consultora?.id}`, dados)
      : await enviarParaApi<Consultora>('POST', '/api/consultoras', dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    roteador.push(`/consultoras/${resultado.dados.id}`);
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="nome"
          rotulo="Nome"
          defaultValue={consultora?.nome}
          erro={erros['nome']}
          maxLength={120}
          required
        />
        <Campo
          nome="codigoMk"
          rotulo="Código MK"
          defaultValue={consultora?.codigoMk ?? ''}
          erro={erros['codigoMk']}
          maxLength={20}
          ajuda="Letras e números. Único na unidade."
        />
      </div>
      <div className={ui.linhaDoFormulario}>
        <CampoDeTelefone
          nome="telefone"
          rotulo="Telefone"
          valorInicial={consultora?.telefone}
          erro={erros['telefone']}
        />
        <Campo
          nome="email"
          rotulo="E-mail"
          type="email"
          defaultValue={consultora?.email ?? ''}
          erro={erros['email']}
          maxLength={254}
        />
      </div>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="dataInicio"
          rotulo="Data de início"
          type="date"
          defaultValue={consultora?.dataInicio ?? ''}
          erro={erros['dataInicio']}
        />
        <Campo
          nome="statusOficial"
          rotulo="Status oficial"
          defaultValue={consultora?.statusOficial ?? ''}
          erro={erros['statusOficial']}
          maxLength={10}
          ajuda="Código oficial (ex.: A3). Vazio = a confirmar."
        />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="iniciadoraId">
            Iniciadora
          </label>
          <select
            className={ui.entrada}
            id="iniciadoraId"
            name="iniciadoraId"
            defaultValue={consultora?.iniciadora?.id ?? ''}
            aria-invalid={erros['iniciadoraId'] ? true : undefined}
          >
            <option value="">Sem iniciadora registrada</option>
            {opcoesDeIniciadora
              .filter((opcao) => opcao.id !== consultora?.id)
              .map((opcao) => (
                <option key={opcao.id} value={opcao.id}>
                  {opcao.nome}
                </option>
              ))}
          </select>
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
          rows={4}
          maxLength={2000}
          defaultValue={consultora?.observacoes ?? ''}
          aria-describedby="observacoes-aviso"
        />
        <span id="observacoes-aviso" className={ui.ajuda}>
          {AVISO_DE_DADOS_SENSIVEIS}
        </span>
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Cadastrar consultora'}
        </button>
      </div>
    </form>
  );
}
