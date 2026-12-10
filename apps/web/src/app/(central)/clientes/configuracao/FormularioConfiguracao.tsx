'use client';

/** Nome que entra no texto do consentimento de ofertas, com a prévia do texto que a cliente vai aceitar. */
import {
  TAMANHO_MAXIMO_DO_NOME_DA_CONSULTORA,
  salvarConfiguracaoDeClientesSchema,
  textoDoConsentimentoDeOfertas,
  type ConfiguracaoDeClientes,
} from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../../componentes/Campo';
import ui from '../../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../../lib/api-cliente';
import { aoEvento, textoDoFormulario } from '../../../../lib/formulario';

export function FormularioConfiguracao({ configuracao }: { configuracao: ConfiguracaoDeClientes }) {
  const roteador = useRouter();
  const [nome, setNome] = useState(configuracao.nomeDaConsultora ?? '');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const previa = nome.trim().length >= 2 ? textoDoConsentimentoDeOfertas(nome.trim()) : null;

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setSalvo(false);
    const dados = { nomeDaConsultora: textoDoFormulario(new FormData(evento.currentTarget), 'nomeDaConsultora') };
    const validacao = salvarConfiguracaoDeClientesSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi<ConfiguracaoDeClientes>('PUT', '/api/clientes/configuracao', dados);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    setSalvo(true);
    roteador.refresh();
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
          Nome salvo.
        </div>
      ) : null}
      <Campo
        nome="nomeDaConsultora"
        rotulo="Nome da consultora"
        value={nome}
        onChange={(evento) => setNome(evento.currentTarget.value)}
        erro={erros['nomeDaConsultora']}
        maxLength={TAMANHO_MAXIMO_DO_NOME_DA_CONSULTORA}
        required
      />
      <div className={ui.campo}>
        <span className={ui.rotulo}>Como o texto vai ficar</span>
        <blockquote className={ui.alertaInfo}>{previa ?? 'Informe o nome para ver o texto.'}</blockquote>
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar nome'}
        </button>
      </div>
    </form>
  );
}
