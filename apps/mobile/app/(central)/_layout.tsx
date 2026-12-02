/** Área logada do app: sem sessão vai para o login; sem unidade, para a escolha de unidade. */
import { Redirect, Stack } from 'expo-router';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { authCliente } from '../../lib/auth-cliente';
import { cores } from '../../lib/tema';

export default function LayoutDaCentral() {
  const { data: sessao, isPending } = authCliente.useSession();
  if (isPending) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;
  if (!sessao) return <Redirect href="/entrar" />;
  if (!sessao.session.activeOrganizationId) return <Redirect href="/selecionar-unidade" />;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: cores.ameixa },
        headerTintColor: '#fff',
        contentStyle: { backgroundColor: cores.fundo },
        headerRight: () => (
          <Pressable
            // Encerra a sessão NO SERVIDOR e apaga o cookie guardado no aparelho.
            onPress={() => void authCliente.signOut()}
            accessibilityRole="button"
          >
            <Text style={{ color: '#fff', fontWeight: '700' }}>Sair</Text>
          </Pressable>
        ),
      }}
    >
      <Stack.Screen name="consultoras" options={{ title: 'Consultoras' }} />
    </Stack>
  );
}
