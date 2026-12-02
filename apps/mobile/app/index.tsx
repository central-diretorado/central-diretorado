/** Porta de entrada: decide para onde ir conforme a sessão. A API confere tudo de novo a cada chamada. */
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { authCliente } from '../lib/auth-cliente';
import { cores } from '../lib/tema';

export default function Inicio() {
  const { data: sessao, isPending } = authCliente.useSession();
  if (isPending) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={cores.rosa} />
      </View>
    );
  }
  if (!sessao) return <Redirect href="/entrar" />;
  if (!sessao.session.activeOrganizationId) return <Redirect href="/selecionar-unidade" />;
  return <Redirect href="/consultoras" />;
}
