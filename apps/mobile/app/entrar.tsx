import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { authCliente, mensagemDoErroDeAuth } from '../lib/auth-cliente';
import { cores } from '../lib/tema';

export default function Entrar() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar() {
    setEnviando(true);
    setErro(null);
    const { error } = await authCliente.signIn.email({ email: email.trim(), password: senha });
    setEnviando(false);
    if (error) {
      setErro(mensagemDoErroDeAuth(error));
      return;
    }
    setSenha(''); // não mantém a senha em memória da tela além do necessário
    router.replace('/');
  }

  return (
    <View style={estilos.tela}>
      <Text style={estilos.titulo}>Central do Diretorado</Text>
      <Text style={estilos.subtitulo}>Entre com o e-mail e a senha da sua conta.</Text>
      {erro ? (
        <Text style={estilos.erro} accessibilityRole="alert">
          {erro}
        </Text>
      ) : null}
      <Text style={estilos.rotulo}>E-mail</Text>
      <TextInput
        style={estilos.entrada}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        accessibilityLabel="E-mail"
      />
      <Text style={estilos.rotulo}>Senha</Text>
      <TextInput
        style={estilos.entrada}
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        accessibilityLabel="Senha"
      />
      <Pressable style={estilos.botao} onPress={() => void entrar()} disabled={enviando} accessibilityRole="button">
        {enviando ? <ActivityIndicator color="#fff" /> : <Text style={estilos.textoDoBotao}>Entrar</Text>}
      </Pressable>
      <Text style={estilos.ajuda}>
        Ainda não tem conta? O acesso é por convite: abra o link que a diretora enviou para você.
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, padding: 24, justifyContent: 'center', gap: 6 },
  titulo: { fontSize: 26, fontWeight: '800', color: cores.ameixa },
  subtitulo: { color: cores.textoSuave, marginBottom: 12 },
  rotulo: { fontWeight: '700', color: cores.textoSuave, marginTop: 8 },
  entrada: {
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: 8,
    padding: 12,
    backgroundColor: cores.superficie,
    color: cores.texto,
  },
  botao: { marginTop: 16, backgroundColor: cores.rosa, borderRadius: 999, padding: 14, alignItems: 'center' },
  textoDoBotao: { color: '#fff', fontWeight: '800' },
  erro: { backgroundColor: cores.erroFundo, color: cores.erroTexto, padding: 10, borderRadius: 8 },
  ajuda: { color: cores.textoSuave, marginTop: 16, fontSize: 13 },
});
