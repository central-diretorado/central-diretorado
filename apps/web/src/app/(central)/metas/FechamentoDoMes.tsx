'use client';

/**
 * Fecha o mês (POST /api/metas/{mes}/fechamento): grava o realizado confirmado. Os campos já vêm com os números de
 * agora (cadastro e funil) e os pontos digitados; quem fecha confere e corrige pelo relatório oficial antes de
 * confirmar. Depois de fechado, o mês só muda se for reaberto.
 */
import { fecharMesSchema, type MesDeMetas } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';
import { formatarMes, numeroDoCampo, type NumerosDoMomento } from '../../../lib/metas';

const valorInicial = (valor: number | null | undefined) => (valor === null || valor === undefined ? '' : String(valor));

export function FechamentoDoMes({ mes, momento }: { mes: MesDeMetas; momento: NumerosDoMomento | null }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function fechar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      inicios: numeroDoCampo(bruto['inicios']),
      ativas: numeroDoCampo(bruto['ativas']),
      a3: numeroDoCampo(bruto['a3']),
      pontos: numeroDoCampo(bruto['pontosDoFechamento']),
    };
    const validacao = fecharMesSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    if (
      !window.confirm(`Fechar ${formatarMes(mes.mes)}? Os números ficam no histórico e o mês só muda se for reaberto.`)
    ) {
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<MesDeMetas>('POST', `/api/metas/${mes.mes}/fechamento`, validacao.data);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(fechar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      <p className={ui.ajuda}>
        {momento
          ? 'Os campos vêm com os números de agora. Confira com o relatório oficial e corrija o que for preciso.'
          : 'Informe os números do relatório oficial do mês.'}
      </p>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="inicios"
          rotulo="Inícios"
          defaultValue={valorInicial(momento?.inicios)}
          erro={erros['inicios']}
          inputMode="numeric"
          autoComplete="off"
          required
        />
        <Campo
          nome="ativas"
          rotulo="Ativas (A1 + A2 + A3)"
          defaultValue={valorInicial(momento?.ativas)}
          erro={erros['ativas']}
          inputMode="numeric"
          autoComplete="off"
          required
        />
      </div>
      <div className={ui.linhaDoFormulario}>
        <Campo
          nome="a3"
          rotulo="Em A3"
          defaultValue={valorInicial(momento?.a3)}
          erro={erros['a3']}
          inputMode="numeric"
          autoComplete="off"
          required
        />
        <Campo
          nome="pontosDoFechamento"
          rotulo="Pontos"
          defaultValue={valorInicial(mes.pontos)}
          erro={erros['pontos']}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Sem dado"
        />
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Fechando…' : 'Fechar o mês'}
        </button>
      </div>
    </form>
  );
}
