/**
 * Confirmar início no app: cria a consultora com os dados do potencial ou vincula uma já cadastrada,
 * "sem repetir o cadastro" (PDF, tela 03). A API faz tudo numa transação só e recusa conversão repetida.
 */
import {
  conversaoDePotencialSchema,
  converterPotencialSchema,
  formatarDia,
  hojeNoFuso,
  type ConverterPotencial,
} from '@central/contratos';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { CampoDeData, lerCampoDeData } from '../../../../componentes/CampoDeData';
import { EscolherConsultora } from '../../../../componentes/EscolherConsultora';
import { Aviso, Botao, CampoDeTexto, Opcoes, estilos } from '../../../../componentes/ui';
import { enviarParaApi } from '../../../../lib/api';
import { useConsultorasAtivas } from '../../../../lib/consultoras';
import { usePermissoes } from '../../../../lib/permissoes';
import { usePotencial } from '../../../../lib/potenciais';
import { cores } from '../../../../lib/tema';

const MODOS = [
  { valor: 'criar' as const, rotulo: 'Criar cadastro' },
  { valor: 'vincular' as const, rotulo: 'Já é consultora' },
];
const ATALHOS_DO_INICIO = [
  { rotulo: 'Hoje', dias: 0 },
  { rotulo: 'Ontem', dias: -1 },
] as const;

export default function ConfirmarInicio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { potencial, erro: erroAoCarregar, carregando } = usePotencial(id);
  const { pode } = usePermissoes();
  const { consultoras, erro: erroDasConsultoras } = useConsultorasAtivas(pode({ consultora: ['ler'] }));
  const [modo, setModo] = useState<'criar' | 'vincular'>('criar');
  const [codigoMk, setCodigoMk] = useState('');
  const [dataInicio, setDataInicio] = useState(formatarDia(hojeNoFuso()));
  // undefined = ainda não mexeu: vale a iniciadora registrada no potencial ("quem trouxe").
  const [iniciadoraId, setIniciadoraId] = useState<string | null | undefined>(undefined);
  const [consultoraId, setConsultoraId] = useState<string | null>(null);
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
        <Aviso tipo="info" texto="O início deste potencial já foi confirmado." />
      </View>
    );
  }
  const idDoPotencial = potencial.id;
  const iniciadoraEscolhida = iniciadoraId === undefined ? (potencial.iniciadora?.id ?? null) : iniciadoraId;

  async function enviar(dados: ConverterPotencial) {
    setErro(null);
    setEnviando(true);
    const resultado = await enviarParaApi(
      'POST',
      `/api/potenciais/${idDoPotencial}/conversao`,
      dados,
      conversaoDePotencialSchema,
    );
    setEnviando(false);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      setErros(resultado.erros);
      return;
    }
    // A página do potencial recarrega ao voltar e mostra o início confirmado.
    router.back();
  }

  function confirmar() {
    const inicio = lerCampoDeData(dataInicio);
    const dados: ConverterPotencial =
      modo === 'criar'
        ? { modo, codigoMk: codigoMk.trim() || null, dataInicio: inicio.valor, iniciadoraId: iniciadoraEscolhida }
        : { modo, consultoraId: consultoraId ?? '' };
    const validacao = converterPotencialSchema.safeParse(dados);
    const errosDosCampos: Record<string, string> = validacao.success
      ? {}
      : Object.fromEntries(validacao.error.issues.map((i) => [String(i.path[0] ?? 'geral'), i.message]));
    if (modo === 'criar' && inicio.erro) errosDosCampos['dataInicio'] = inicio.erro;
    if (modo === 'vincular' && !consultoraId) errosDosCampos['consultoraId'] = 'Escolha a consultora.';
    setErros(errosDosCampos);
    if (Object.keys(errosDosCampos).length > 0) return;

    Alert.alert('Confirmar o início?', 'O potencial vira consultora e passa a contar nas metas do mês.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Confirmar', onPress: () => void enviar(dados) },
    ]);
  }

  return (
    <ScrollView
      contentContainerStyle={estilos.tela}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <Text style={[estilos.textoSuave, { marginBottom: 12 }]}>
        {potencial.nome} vira consultora e entra nas metas do mês.
      </Text>
      {erro ? <Aviso tipo="erro" texto={erro} /> : null}
      {erroDasConsultoras ? <Aviso tipo="erro" texto={erroDasConsultoras} /> : null}
      <Opcoes rotulo="Cadastro da consultora" opcoes={MODOS} valor={modo} aoEscolher={setModo} />
      {modo === 'criar' ? (
        <>
          <CampoDeTexto
            rotulo="Código MK"
            value={codigoMk}
            onChangeText={setCodigoMk}
            erro={erros['codigoMk']}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={20}
            ajuda="Pode ficar em branco e ser preenchido depois."
          />
          <CampoDeData
            rotulo="Data de início"
            texto={dataInicio}
            aoMudar={setDataInicio}
            atalhos={ATALHOS_DO_INICIO}
            erro={erros['dataInicio']}
          />
          <EscolherConsultora
            rotulo="Iniciadora"
            consultoras={consultoras}
            selecionada={iniciadoraEscolhida}
            aoEscolher={setIniciadoraId}
            rotuloDeNenhuma="Sem iniciadora registrada"
            erro={erros['iniciadoraId']}
          />
        </>
      ) : (
        <EscolherConsultora
          rotulo="Consultora"
          consultoras={consultoras}
          selecionada={consultoraId}
          aoEscolher={setConsultoraId}
          erro={erros['consultoraId']}
        />
      )}
      <Botao titulo="Confirmar início" aoTocar={confirmar} carregando={enviando} />
    </ScrollView>
  );
}
