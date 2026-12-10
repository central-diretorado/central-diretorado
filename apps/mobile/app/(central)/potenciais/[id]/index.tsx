/**
 * Página do potencial no app: situação no funil, ligar e WhatsApp, ações (registrar contato, editar,
 * confirmar início) e o histórico de contatos.
 */
import {
  ROTULOS_DAS_ETAPAS,
  ROTULOS_DOS_CANAIS,
  ROTULOS_DOS_INTERESSES,
  formatarDia,
  formatarTelefone,
  hojeNoFuso,
  interacaoSchema,
  linkDeLigacao,
  linkDoWhatsApp,
  type Interacao,
} from '@central/contratos';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { EtapaDoPotencial, SeloAtrasado } from '../../../../componentes/EtapaDoPotencial';
import { Aviso, Botao, Cartao, TituloDaSecao, estilos } from '../../../../componentes/ui';
import { buscarNaApi, mensagemDaFalha } from '../../../../lib/api';
import { usePermissoes } from '../../../../lib/permissoes';
import { usePotencial } from '../../../../lib/potenciais';
import { cores } from '../../../../lib/tema';

const listaDeInteracoesSchema = interacaoSchema.array();

function descreverContato(interacao: Interacao): string {
  const partes = [interacao.resposta];
  if (interacao.etapaNova) partes.push(`Etapa: ${ROTULOS_DAS_ETAPAS[interacao.etapaNova]}`);
  if (interacao.proximaAcao) partes.push(`Próxima ação: ${interacao.proximaAcao}`);
  if (interacao.proximoContatoEm) partes.push(`Retorno: ${formatarDia(interacao.proximoContatoEm)}`);
  return partes.filter(Boolean).join(' · ');
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Text style={[estilos.textoSuave, { fontSize: 12, fontWeight: '800' }]}>{rotulo.toUpperCase()}</Text>
      <Text style={{ color: cores.texto }}>{valor || '—'}</Text>
    </View>
  );
}

function abrir(url: string | null) {
  if (!url) return;
  Linking.openURL(url).catch(() =>
    Alert.alert('Não foi possível abrir', 'Verifique se o aparelho tem o app instalado.'),
  );
}

export default function PaginaDoPotencial() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { potencial, erro, carregando, recarregar } = usePotencial(id);
  const { pode } = usePermissoes();
  const [interacoes, setInteracoes] = useState<Interacao[]>([]);
  const [erroDoHistorico, setErroDoHistorico] = useState<string | null>(null);
  const [atualizando, setAtualizando] = useState(false);

  const carregarHistorico = useCallback(
    () =>
      potencial
        ? buscarNaApi(`/api/potenciais/${potencial.id}/interacoes`, listaDeInteracoesSchema).then(
            (lista) => {
              setInteracoes(lista);
              setErroDoHistorico(null);
            },
            (falha: unknown) => setErroDoHistorico(mensagemDaFalha(falha)),
          )
        : Promise.resolve(),
    [potencial],
  );
  useFocusEffect(
    useCallback(() => {
      void carregarHistorico();
    }, [carregarHistorico]),
  );

  if (carregando) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;
  if (!potencial) {
    return (
      <View style={estilos.tela}>
        <Aviso tipo="erro" texto={erro ?? 'Potencial não encontrado.'} />
      </View>
    );
  }

  const convertido = potencial.etapa === 'inicio';
  const podeEditar = !convertido && pode({ potencial: ['editar'] });
  const podeConverter = !convertido && pode({ potencial: ['converter'], consultora: ['criar'] });
  const ligacao = potencial.telefone ? linkDeLigacao(potencial.telefone) : null;
  const whatsApp = potencial.telefone ? linkDoWhatsApp(potencial.telefone) : null;

  return (
    <ScrollView
      contentContainerStyle={estilos.tela}
      refreshControl={
        <RefreshControl
          refreshing={atualizando}
          onRefresh={() => {
            setAtualizando(true);
            void Promise.all([recarregar(), carregarHistorico()]).finally(() => setAtualizando(false));
          }}
        />
      }
    >
      <Stack.Screen options={{ title: potencial.nome }} />

      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <EtapaDoPotencial etapa={potencial.etapa} />
        {potencial.retornoAtrasado ? <SeloAtrasado /> : null}
      </View>

      {convertido && potencial.consultora ? (
        <Aviso
          tipo="sucesso"
          texto={`Início confirmado em ${
            potencial.convertidoEm ? formatarDia(hojeNoFuso(new Date(potencial.convertidoEm))) : '—'
          }. Cadastro da consultora: ${potencial.consultora.nome}.`}
        />
      ) : null}

      {potencial.proximaAcao || potencial.proximoContatoEm ? (
        <Cartao>
          {potencial.proximaAcao ? (
            <Text style={{ color: cores.texto, fontWeight: '700' }}>{potencial.proximaAcao}</Text>
          ) : null}
          {potencial.proximoContatoEm ? (
            <Text style={{ color: potencial.retornoAtrasado ? cores.alertaTexto : cores.textoSuave }}>
              Retorno: {formatarDia(potencial.proximoContatoEm)}
            </Text>
          ) : null}
        </Cartao>
      ) : null}

      {ligacao || whatsApp ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {ligacao ? (
            <View style={{ flex: 1 }}>
              <Botao titulo="Ligar" variante="secundario" aoTocar={() => abrir(ligacao)} />
            </View>
          ) : null}
          {whatsApp ? (
            <View style={{ flex: 1 }}>
              <Botao titulo="WhatsApp" variante="secundario" aoTocar={() => abrir(whatsApp)} />
            </View>
          ) : null}
        </View>
      ) : null}

      {podeEditar ? (
        <View style={{ gap: 8, marginBottom: 12 }}>
          <Botao titulo="Registrar contato" aoTocar={() => router.push(`/potenciais/${potencial.id}/contato`)} />
          <Botao
            titulo="Editar dados"
            variante="secundario"
            aoTocar={() => router.push(`/potenciais/${potencial.id}/editar`)}
          />
        </View>
      ) : null}

      <Cartao>
        <TituloDaSecao>Histórico de contatos</TituloDaSecao>
        {erroDoHistorico ? <Aviso tipo="erro" texto={erroDoHistorico} /> : null}
        {interacoes.length === 0 && !erroDoHistorico ? (
          <Text style={estilos.textoSuave}>Nenhum contato registrado ainda.</Text>
        ) : null}
        {interacoes.map((interacao) => (
          <View key={interacao.id} style={{ borderTopColor: cores.borda, borderTopWidth: 1, paddingVertical: 8 }}>
            <Text style={{ fontWeight: '700', color: cores.texto }}>
              {formatarDia(interacao.ocorridoEm)} · {ROTULOS_DOS_CANAIS[interacao.canal]}
              {interacao.interesse ? ` · interesse ${ROTULOS_DOS_INTERESSES[interacao.interesse].toLowerCase()}` : ''}
            </Text>
            {descreverContato(interacao) ? (
              <Text style={{ color: cores.texto }}>{descreverContato(interacao)}</Text>
            ) : null}
            {interacao.registradaPor ? (
              <Text style={[estilos.textoSuave, { fontSize: 12 }]}>por {interacao.registradaPor.nome}</Text>
            ) : null}
          </View>
        ))}
      </Cartao>

      <Cartao>
        <TituloDaSecao>Dados</TituloDaSecao>
        <Dado rotulo="Telefone" valor={potencial.telefone ? formatarTelefone(potencial.telefone) : null} />
        <Dado rotulo="E-mail" valor={potencial.email} />
        <Dado rotulo="Quem trouxe" valor={potencial.iniciadora?.nome ?? null} />
        <Dado
          rotulo="Último contato"
          valor={potencial.ultimoContatoEm ? formatarDia(potencial.ultimoContatoEm) : null}
        />
        <Dado rotulo="Observações" valor={potencial.observacoes} />
      </Cartao>

      {podeConverter ? (
        <Cartao>
          <TituloDaSecao>Início confirmado?</TituloDaSecao>
          <Text style={[estilos.textoSuave, { marginBottom: 10 }]}>
            O potencial vira consultora, sem repetir o cadastro, e entra nas metas do mês.
          </Text>
          <Botao
            titulo="Confirmar início"
            aoTocar={() => router.push(`/potenciais/${potencial.id}/confirmar-inicio`)}
          />
        </Cartao>
      ) : null}
    </ScrollView>
  );
}
