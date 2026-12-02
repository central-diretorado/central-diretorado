import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { authCliente } from '../lib/auth-cliente';
import { cores } from '../lib/tema';

export default function SelecionarUnidade() {
  const { data: unidades, isPending } = authCliente.useListOrganizations();
  const [erro, setErro] = useState<string | null>(null);

  async function escolher(unidadeId: string) {
    setErro(null);
    // A identidade confere se você é membro da unidade antes de ativá-la.
    const { error } = await authCliente.organization.setActive({ organizationId: unidadeId });
    if (error) setErro('Não foi possível abrir esta unidade.');
    else router.replace('/consultoras');
  }

  if (isPending) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;

  return (
    <View style={estilos.tela}>
      {erro ? <Text style={estilos.erro}>{erro}</Text> : null}
      <FlatList
        data={unidades ?? []}
        keyExtractor={(unidade) => unidade.id}
        ListEmptyComponent={
          <Text style={estilos.vazio}>Sua conta ainda não faz parte de nenhuma unidade. Peça um convite.</Text>
        }
        renderItem={({ item }) => (
          <Pressable style={estilos.item} onPress={() => void escolher(item.id)} accessibilityRole="button">
            <Text style={estilos.nome}>{item.name}</Text>
          </Pressable>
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
    padding: 16,
    marginBottom: 10,
  },
  nome: { fontWeight: '800', color: cores.texto },
  vazio: { color: cores.textoSuave, textAlign: 'center', marginTop: 24 },
  erro: { backgroundColor: cores.erroFundo, color: cores.erroTexto, padding: 10, borderRadius: 8, marginBottom: 10 },
});
