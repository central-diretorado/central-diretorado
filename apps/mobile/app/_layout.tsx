import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { cores } from '../lib/tema';

export default function LayoutRaiz() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: cores.ameixa },
          headerTintColor: '#fff',
          contentStyle: { backgroundColor: cores.fundo },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="entrar" options={{ title: 'Entrar' }} />
        <Stack.Screen name="selecionar-unidade" options={{ title: 'Escolha a unidade' }} />
        <Stack.Screen name="(central)" options={{ headerShown: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
