'use client';

/**
 * As duas listas da configuração, digitadas como texto ("P1, P2, P3, T"). O schema do contrato normaliza e recusa
 * o mesmo status nas duas listas; a API valida de novo.
 *
 * Na unidade que nunca salvou a configuração, os campos vêm preenchidos com a regra confirmada pela diretora. Nada
 * muda até alguém salvar: a gravação é que vale, e ela fica no histórico de alterações (ADR 0025).
 */
import {
  REGRA_CONFIRMADA_DA_REATIVACAO,
  salvarConfiguracaoDaReativacaoSchema,
  type ConfiguracaoDaReativacao,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../../lib/formulario';
import { lerListaDeStatus } from '../../../../lib/reativacao';

export function FormularioConfiguracao({ configuracao }: { configuracao: ConfiguracaoDaReativacao }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salva, setSalva] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const nuncaSalva = configuracao.atualizadoEm === null;
  const inicial = nuncaSalva ? REGRA_CONFIRMADA_DA_REATIVACAO : configuracao;

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const validacao = salvarConfiguracaoDaReativacaoSchema.safeParse({
      statusElegiveis: lerListaDeStatus(bruto['statusElegiveis'] ?? ''),
      statusAtivos: lerListaDeStatus(bruto['statusAtivos'] ?? ''),
    });
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalva(false);
    setEnviando(true);
    const resultado = await enviarParaApi<ConfiguracaoDaReativacao>(
      'PUT',
      '/api/reativacao/configuracao',
      validacao.data,
    );
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    setSalva(true);
    roteador.refresh();
  }

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {nuncaSalva && !salva ? (
        <div className={ui.alertaInfo}>
          Os campos vêm preenchidos com a regra confirmada pela diretora. Confira e salve para ela valer nesta unidade.
        </div>
      ) : null}
      {salva ? (
        <div className={ui.alertaSucesso} role="status">
          Configuração salva.
        </div>
      ) : null}
      <Campo
        nome="statusElegiveis"
        rotulo="Status que colocam a consultora na base"
        ajuda="Códigos oficiais separados por vírgula, como aparecem no cadastro. Ex.: P1, P2, P3, T"
        defaultValue={inicial.statusElegiveis.join(', ')}
        maxLength={300}
        erro={erros['statusElegiveis']}
      />
      <Campo
        nome="statusAtivos"
        rotulo="Status que confirmam a reativação"
        ajuda="Ex.: A1, A2, A3. Um status não pode estar nas duas listas."
        defaultValue={inicial.statusAtivos.join(', ')}
        maxLength={300}
        erro={erros['statusAtivos']}
      />
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar configuração'}
        </button>
      </div>
    </form>
  );
}
