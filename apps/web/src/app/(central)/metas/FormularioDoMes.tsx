'use client';

/**
 * Metas e pontos do mês (PUT /api/metas/{mes}). Valida no navegador com o MESMO schema da API; a API valida de novo
 * e a regra que vale é a dela (mês fechado não muda; pontos realizados só até o mês atual). Gravar substitui tudo:
 * campo vazio = sem meta, ou sem dado.
 */
import { gravarMesDeMetasSchema, type MesDeMetas } from '@central/contratos';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Campo } from '../../../componentes/Campo';
import ui from '../../../componentes/ui.module.css';
import { enviarParaApi } from '../../../lib/api-cliente';
import { aoEvento, camposDoFormulario } from '../../../lib/formulario';
import { numeroDoCampo } from '../../../lib/metas';

const valorInicial = (valor: number | null) => (valor === null ? '' : String(valor));

export function FormularioDoMes({ mes, futuro }: { mes: MesDeMetas; futuro: boolean }) {
  const roteador = useRouter();
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function salvar(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const bruto = camposDoFormulario(evento.currentTarget);
    const dados = {
      metaPontos: numeroDoCampo(bruto['metaPontos']),
      metaInicios: numeroDoCampo(bruto['metaInicios']),
      metaAtivas: numeroDoCampo(bruto['metaAtivas']),
      metaA3: numeroDoCampo(bruto['metaA3']),
      // Mês futuro não tem pontos realizados: o campo nem aparece.
      ...(futuro ? {} : { pontos: numeroDoCampo(bruto['pontos']) }),
      observacoes: bruto['observacoes'] ?? '',
    };
    const validacao = gravarMesDeMetasSchema.safeParse(dados);
    if (!validacao.success) {
      setErros(Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message])));
      return;
    }
    setErros({});
    setErro(null);
    setSalvo(false);
    setEnviando(true);
    const resultado = await enviarParaApi<MesDeMetas>('PUT', `/api/metas/${mes.mes}`, validacao.data);
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    setSalvo(true);
    roteador.refresh();
  }

  const campoDeMeta = (nome: 'metaPontos' | 'metaInicios' | 'metaAtivas' | 'metaA3', rotulo: string) => (
    <Campo
      nome={nome}
      rotulo={rotulo}
      defaultValue={valorInicial(mes[nome])}
      erro={erros[nome]}
      inputMode="numeric"
      autoComplete="off"
      placeholder="Sem meta"
    />
  );

  return (
    <form className={ui.formulario} onSubmit={aoEvento(salvar)} noValidate>
      {erro ? (
        <div className={ui.alertaErro} role="alert">
          {erro}
        </div>
      ) : null}
      {salvo ? (
        <div className={ui.alertaSucesso} role="status">
          Metas do mês salvas.
        </div>
      ) : null}
      <div className={ui.linhaDoFormulario}>
        {campoDeMeta('metaPontos', 'Meta de pontos')}
        {campoDeMeta('metaInicios', 'Meta de inícios')}
      </div>
      <div className={ui.linhaDoFormulario}>
        {campoDeMeta('metaAtivas', 'Meta de ativas (A1 + A2 + A3)')}
        {campoDeMeta('metaA3', 'Meta de consultoras em A3')}
      </div>
      {futuro ? null : (
        <Campo
          nome="pontos"
          rotulo="Pontos realizados no mês"
          defaultValue={valorInicial(mes.pontos)}
          erro={erros['pontos']}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Sem dado"
          ajuda="Copie do relatório oficial (Em Sintonia). O sistema não calcula pontos."
        />
      )}
      <div className={ui.campo}>
        <label className={ui.rotulo} htmlFor="observacoes">
          Observações
        </label>
        <textarea
          className={ui.entrada}
          id="observacoes"
          name="observacoes"
          rows={2}
          maxLength={1000}
          defaultValue={mes.observacoes ?? ''}
        />
        {erros['observacoes'] ? <span className={ui.erroDoCampo}>{erros['observacoes']}</span> : null}
      </div>
      <div className={ui.acoes}>
        <button className={ui.botao} type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar metas do mês'}
        </button>
      </div>
    </form>
  );
}
