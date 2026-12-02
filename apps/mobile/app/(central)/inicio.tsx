/**
 * Tela inicial do app: os módulos que o papel da pessoa permite e os indicadores do funil.
 * Esconder um módulo é só conveniência: a API continua sendo quem decide o acesso.
 */
import { METAS_PROVISORIAS_DO_FUNIL, resumoPotenciaisSchema, type ResumoPotenciais } from '@central/contratos';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { Aviso, Botao, Cartao, TituloDaSecao, estilos } from '../../componentes/ui';
import { buscarNaApi } from '../../lib/api';
import { authCliente } from '../../lib/auth-cliente';
import { usePermissoes } from '../../lib/permissoes';
import { cores } from '../../lib/tema';

function Indicador({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${rotulo}: ${valor}`}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: cores.rosa }}>{valor}</Text>
      <Text style={estilos.textoSuave}>{rotulo}</Text>
    </View>
  );
}

export default function Inicio() {
  const { carregando, pode } = usePermissoes();
  const { data: unidade } = authCliente.useActiveOrganization();
  const [resumo, setResumo] = useState<ResumoPotenciais | null>(null);
  const podeVerFunil = pode({ potencial: ['ler'] });
  const podeVerConsultoras = pode({ consultora: ['ler'] });

  // Recarrega ao voltar para a tela (ex.: depois de registrar um contato).
  const carregar = useCallback(
    () =>
      podeVerFunil
        ? buscarNaApi('/api/potenciais/resumo', resumoPotenciaisSchema).then(setResumo, () => setResumo(null))
        : Promise.resolve(),
    [podeVerFunil],
  );
  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar]),
  );

  if (carregando) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;

  return (
    <ScrollView contentContainerStyle={estilos.tela}>
      {unidade ? <Text style={[estilos.textoSuave, { marginBottom: 12 }]}>Unidade {unidade.name}</Text> : null}

      {podeVerFunil ? (
        <Cartao>
          <TituloDaSecao>Potenciais</TituloDaSecao>
          {resumo ? (
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
              <Indicador
                rotulo="Contatos hoje"
                valor={`${resumo.contatosHoje} / ${METAS_PROVISORIAS_DO_FUNIL.contatosPorDia}`}
              />
              <Indicador
                rotulo="Inícios no mês"
                valor={`${resumo.iniciosNoMes} / ${METAS_PROVISORIAS_DO_FUNIL.iniciosPorMes}`}
              />
              <Indicador rotulo="Atrasados" valor={String(resumo.retornosAtrasados)} />
            </View>
          ) : null}
          <Botao titulo="Abrir o funil" aoTocar={() => router.push('/potenciais')} />
        </Cartao>
      ) : null}

      {podeVerConsultoras ? (
        <Cartao>
          <TituloDaSecao>Consultoras</TituloDaSecao>
          <Text style={[estilos.textoSuave, { marginBottom: 12 }]}>Cadastro único da equipe.</Text>
          <Botao titulo="Ver consultoras" variante="secundario" aoTocar={() => router.push('/consultoras')} />
        </Cartao>
      ) : null}

      {!podeVerFunil && !podeVerConsultoras ? (
        <Aviso
          tipo="info"
          texto="Boas-vindas! Seu acesso individual (trilha, cursos e agenda) chega com os próximos módulos."
        />
      ) : null}

      <Botao titulo="Trocar de unidade" variante="secundario" aoTocar={() => router.push('/selecionar-unidade')} />
    </ScrollView>
  );
}
