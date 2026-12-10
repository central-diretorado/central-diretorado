'use client';

/**
 * Ações da venda: registrar e remover recebimento, e cancelar. Validam no navegador com os MESMOS schemas da API
 * (@central/contratos); a API valida de novo e a regra que vale é a dela.
 */
import {
  cancelarVendaSchema,
  formatarReais,
  hojeNoFuso,
  MOTIVOS_DE_CANCELAMENTO,
  registrarRecebimentoSchema,
  ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO,
  type Venda,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BotaoDeAcao } from '../../../../componentes/BotaoDeAcao';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento } from '../../../../lib/formulario';
import { dadosDoCancelamento, dadosDoRecebimento, pedeDataDoEstorno, valorParaCampo } from '../../../../lib/vendas';

function errosDoSchema(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  return Object.fromEntries(issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]));
}

export function RegistroDeRecebimento({ vendaId, saldoEmCentavos }: { vendaId: string; saldoEmCentavos: number }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoje = hojeNoFuso();

  async function registrar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const { recebimento, erros: errosDoValor } = dadosDoRecebimento(new FormData(formulario));
    const validacao = registrarRecebimentoSchema.safeParse(recebimento);
    const todos = { ...(validacao.success ? {} : errosDoSchema(validacao.error.issues)), ...errosDoValor };
    if (Object.keys(todos).length > 0) {
      setErros(todos);
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<Venda>('POST', `/api/vendas/${vendaId}/recebimentos`, recebimento);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    formulario.reset();
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(registrar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="data"
          rotulo="Dia do pagamento"
          type="date"
          defaultValue={hoje}
          max={hoje}
          erro={erros['data']}
          required
        />
        <Campo
          nome="valor"
          rotulo="Valor recebido (R$)"
          inputMode="decimal"
          defaultValue={valorParaCampo(saldoEmCentavos)}
          erro={erros['valorEmCentavos']}
          ajuda={`Falta receber ${formatarReais(saldoEmCentavos)}. Pagamento em partes: registre cada parte.`}
          maxLength={16}
          required
        />
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Registrando…' : 'Registrar recebimento'}
        </button>
      </div>
    </form>
  );
}

export function RemoverRecebimento({ vendaId, recebimentoId }: { vendaId: string; recebimentoId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Remover"
      rotuloEnviando="Removendo…"
      confirmacao="Remover este recebimento lançado por engano? Ele continua no histórico, mas deixa de contar."
      executar={() => enviarParaApi('POST', `/api/vendas/${vendaId}/recebimentos/${recebimentoId}/remover`)}
    />
  );
}

export function CancelamentoDaVenda({ vendaId, recebidoEmCentavos }: { vendaId: string; recebidoEmCentavos: number }) {
  const roteador = useRouter();
  const [motivo, setMotivo] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hoje = hojeNoFuso();
  const pedeEstorno = pedeDataDoEstorno(motivo, recebidoEmCentavos);
  const precisaRemover = motivo === 'erro_de_lancamento' && recebidoEmCentavos > 0;

  async function cancelar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = dadosDoCancelamento(new FormData(evento.currentTarget), recebidoEmCentavos);
    const validacao = cancelarVendaSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(errosDoSchema(validacao.error.issues));
      return;
    }
    const aviso = pedeEstorno
      ? `Cancelar a venda e registrar a devolução de ${formatarReais(recebidoEmCentavos)} à cliente?`
      : 'Cancelar esta venda? Ela sai dos indicadores e não pode ser reaberta.';
    if (!window.confirm(aviso)) return;
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<Venda>('POST', `/api/vendas/${vendaId}/cancelar`, dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(cancelar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="motivo">
            Motivo
          </label>
          <select
            className={ui.entrada}
            id="motivo"
            name="motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            required
            aria-invalid={erros['motivo'] ? true : undefined}
            aria-describedby={erros['motivo'] ? 'motivo-erro' : undefined}
          >
            <option value="">Escolha</option>
            {MOTIVOS_DE_CANCELAMENTO.map((opcao) => (
              <option key={opcao} value={opcao}>
                {ROTULOS_DOS_MOTIVOS_DE_CANCELAMENTO[opcao]}
              </option>
            ))}
          </select>
          {erros['motivo'] ? (
            <span id="motivo-erro" className={ui.erroDoCampo} role="alert">
              {erros['motivo']}
            </span>
          ) : null}
        </div>
        {pedeEstorno ? (
          <Campo
            nome="dataDoEstorno"
            rotulo="Dia em que o dinheiro voltou para a cliente"
            type="date"
            defaultValue={hoje}
            max={hoje}
            erro={erros['dataDoEstorno']}
            ajuda={`Os ${formatarReais(recebidoEmCentavos)} recebidos viram um estorno nesse dia.`}
            required
          />
        ) : null}
      </div>
      {precisaRemover ? (
        <div className={ui.alertaInfo} role="status">
          Num erro de lançamento, remova antes os recebimentos desta venda. Se o dinheiro voltou para a cliente, o
          motivo é devolução ou desistência.
        </div>
      ) : null}
      <div className={ui.acoes}>
        <button className={ui.botaoPerigo} type="submit" disabled={enviando || precisaRemover}>
          {enviando ? 'Cancelando…' : 'Cancelar venda'}
        </button>
      </div>
    </form>
  );
}
