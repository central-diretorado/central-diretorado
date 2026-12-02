/** Lista de consultoras da unidade ativa (tela 02 da especificação, versão de leitura no app). */
import { consultoraSchema, paginaSchema, type Consultora } from '@central/contratos';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { buscarNaApi, ErroDaApi } from '../../lib/api';
import { cores } from '../../lib/tema';

const respostaSchema = paginaSchema(consultoraSchema);

export default function Consultoras() {
  const [consultoras, setConsultoras] = useState<Consultora[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizando, setAtualizando] = useState(false);

  // Os setState ficam nos callbacks da promessa, nunca síncronos dentro do useEffect: um setState síncrono
  // no efeito causa renderização em cascata (regra react/set-state-in-effect). O erro antigo só some quando
  // a nova resposta chega, sem piscar na tela ao puxar para atualizar.
  const carregar = useCallback(
    () =>
      buscarNaApi('/api/consultoras?tamanhoPagina=100', respostaSchema).then(
        (pagina) => {
          setConsultoras(pagina.itens);
          setErro(null);
        },
        (falha: unknown) => {
          setErro(
            falha instanceof ErroDaApi && falha.codigo === 'SEM_PERMISSAO'
              ? 'Seu papel nesta unidade não permite ver a equipe.'
              : 'Não foi possível carregar. Puxe para tentar de novo.',
          );
        },
      ),
    [],
  );

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (consultoras === null && !erro) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;

  return (
    <View style={estilos.tela}>
      {erro ? <Text style={estilos.erro}>{erro}</Text> : null}
      <FlatList
        data={consultoras ?? []}
        keyExtractor={(consultora) => consultora.id}
        refreshControl={
          <RefreshControl
            refreshing={atualizando}
            onRefresh={() => {
              setAtualizando(true);
              void carregar().finally(() => setAtualizando(false));
            }}
          />
        }
        ListEmptyComponent={erro ? undefined : <Text style={estilos.vazio}>Nenhuma consultora cadastrada.</Text>}
        renderItem={({ item }) => (
          <View style={estilos.item}>
            <Text style={estilos.nome}>{item.nome}</Text>
            <Text style={estilos.detalhe}>
              {item.codigoMk ?? 'Sem código MK'} · {item.statusOficial ?? 'A confirmar'}
            </Text>
          </View>
        )}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, padding: 16 },
  item: {
    backgroundColor: cores.superficie,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
  },
  nome: { fontWeight: '800', color: cores.texto },
  detalhe: { color: cores.textoSuave, marginTop: 2 },
  vazio: { color: cores.textoSuave, textAlign: 'center', marginTop: 24 },
  erro: { backgroundColor: cores.erroFundo, color: cores.erroTexto, padding: 10, borderRadius: 8, marginBottom: 10 },
});
