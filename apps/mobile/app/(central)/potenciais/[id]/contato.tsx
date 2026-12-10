/**
 * Registrar contato no app (a ação mais comum no celular): canal, resposta, interesse e, se for o caso,
 * nova etapa, próxima ação e próximo retorno. Quem registrou vem do login: a API tira do token.
 */
import {
  AVISO_DE_DADOS_SENSIVEIS,
  CANAIS_DE_CONTATO,
  ETAPAS_EDITAVEIS,
  NIVEIS_DE_INTERESSE,
  ROTULOS_DAS_ETAPAS,
  ROTULOS_DOS_CANAIS,
  ROTULOS_DOS_INTERESSES,
  formatarDia,
  hojeNoFuso,
  interacaoSchema,
  registrarContatoSchema,
  type CanalDeContato,
  type NivelDeInteresse,
} from '@central/contratos';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { CampoDeData, lerCampoDeData } from '../../../../componentes/CampoDeData';
import { Aviso, Botao, CampoDeTexto, Opcoes, estilos } from '../../../../componentes/ui';
import { enviarParaApi } from '../../../../lib/api';
import { usePotencial } from '../../../../lib/potenciais';
import { cores } from '../../../../lib/tema';

type EtapaEditavel = (typeof ETAPAS_EDITAVEIS)[number];

const ATALHOS_DO_DIA = [
  { rotulo: 'Hoje', dias: 0 },
  { rotulo: 'Ontem', dias: -1 },
] as const;
const ATALHOS_DO_RETORNO = [
  { rotulo: 'Amanhã', dias: 1 },
  { rotulo: 'Em 3 dias', dias: 3 },
  { rotulo: 'Em 1 semana', dias: 7 },
] as const;

export default function RegistrarContato() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { potencial, erro: erroAoCarregar, carregando } = usePotencial(id);
  const [dia, setDia] = useState(formatarDia(hojeNoFuso()));
  const [canal, setCanal] = useState<CanalDeContato | null>(null);
  const [interesse, setInteresse] = useState<NivelDeInteresse | 'nao_avaliado'>('nao_avaliado');
  const [resposta, setResposta] = useState('');
  const [etapa, setEtapa] = useState<EtapaEditavel | 'manter'>('manter');
  const [proximaAcao, setProximaAcao] = useState('');
  const [retorno, setRetorno] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (carregando) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;
  if (!potencial) {
    return (
      <View style={estilos.tela}>
        <Aviso tipo="erro" texto={erroAoCarregar ?? 'Potencial não encontrado.'} />
      </View>
    );
  }
  if (potencial.etapa === 'inicio') {
    return (
      <View style={estilos.tela}>
        <Aviso tipo="info" texto="Este potencial já virou consultora: não recebe mais contatos do funil." />
      </View>
    );
  }
  const idDoPotencial = potencial.id;

  async function registrar() {
    const ocorrido = lerCampoDeData(dia);
    const proximo = lerCampoDeData(retorno);
    const dados = {
      ocorridoEm: ocorrido.valor ?? undefined,
      canal: canal ?? undefined,
      resposta,
      interesse: interesse === 'nao_avaliado' ? null : interesse,
      etapa: etapa === 'manter' ? undefined : etapa,
      // Vazio = não mexe na próxima ação nem no retorno que já estão no potencial.
      proximaAcao: proximaAcao.trim() || undefined,
      proximoContatoEm: proximo.valor ?? undefined,
    };
    const validacao = registrarContatoSchema.safeParse(dados);
    const errosDosCampos: Record<string, string> = validacao.success
      ? {}
      : Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]));
    if (ocorrido.erro) errosDosCampos['ocorridoEm'] = ocorrido.erro;
    if (proximo.erro) errosDosCampos['proximoContatoEm'] = proximo.erro;
    setErros(errosDosCampos);
    if (Object.keys(errosDosCampos).length > 0) return;

    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi(
      'POST',
      `/api/potenciais/${idDoPotencial}/interacoes`,
      dados,
      interacaoSchema,
    );
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    // A página do potencial recarrega ao voltar (useFocusEffect) e já mostra o contato.
    router.back();
  }

  return (
    <ScrollView
      contentContainerStyle={estilos.tela}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {erro ? <Aviso tipo="erro" texto={erro} /> : null}
      <Opcoes
        rotulo="Canal"
        opcoes={CANAIS_DE_CONTATO.map((valor) => ({ valor, rotulo: ROTULOS_DOS_CANAIS[valor] }))}
        valor={canal}
        aoEscolher={setCanal}
        erro={erros['canal']}
      />
      <CampoDeData
        rotulo="Dia do contato"
        texto={dia}
        aoMudar={setDia}
        atalhos={ATALHOS_DO_DIA}
        erro={erros['ocorridoEm']}
      />
      <CampoDeTexto
        rotulo="Resposta"
        value={resposta}
        onChangeText={setResposta}
        erro={erros['resposta']}
        maxLength={500}
        multilinha
        placeholder="O que a pessoa disse"
        ajuda={AVISO_DE_DADOS_SENSIVEIS}
      />
      <Opcoes
        rotulo="Interesse"
        opcoes={[
          { valor: 'nao_avaliado' as const, rotulo: 'Não avaliado' },
          ...NIVEIS_DE_INTERESSE.map((valor) => ({ valor, rotulo: ROTULOS_DOS_INTERESSES[valor] })),
        ]}
        valor={interesse}
        aoEscolher={setInteresse}
      />
      <Opcoes
        rotulo="Etapa"
        opcoes={[
          { valor: 'manter' as const, rotulo: `Manter (${ROTULOS_DAS_ETAPAS[potencial.etapa]})` },
          ...ETAPAS_EDITAVEIS.filter((valor) => valor !== potencial.etapa).map((valor) => ({
            valor,
            rotulo: ROTULOS_DAS_ETAPAS[valor],
          })),
        ]}
        valor={etapa}
        aoEscolher={setEtapa}
        erro={erros['etapa']}
      />
      <CampoDeTexto
        rotulo="Próxima ação"
        value={proximaAcao}
        onChangeText={setProximaAcao}
        erro={erros['proximaAcao']}
        maxLength={200}
        placeholder={potencial.proximaAcao ?? 'Ex.: enviar convite'}
        ajuda="Em branco, mantém a atual."
      />
      <CampoDeData
        rotulo="Próximo contato"
        texto={retorno}
        aoMudar={setRetorno}
        atalhos={ATALHOS_DO_RETORNO}
        erro={erros['proximoContatoEm']}
      />
      <Botao titulo="Registrar contato" aoTocar={() => void registrar()} carregando={enviando} />
    </ScrollView>
  );
}
