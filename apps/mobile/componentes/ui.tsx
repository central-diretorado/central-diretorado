/**
 * Componentes básicos das telas do app, com as cores do protótipo (lib/tema.ts) e acessibilidade:
 * rótulos lidos pelo leitor de tela, erros anunciados e opções como grupo de escolha única.
 */
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { cores } from '../lib/tema';

export function Botao({
  titulo,
  aoTocar,
  variante = 'principal',
  desabilitado = false,
  carregando = false,
}: {
  titulo: string;
  aoTocar: () => void;
  variante?: 'principal' | 'secundario';
  desabilitado?: boolean;
  carregando?: boolean;
}) {
  const principal = variante === 'principal';
  return (
    <Pressable
      onPress={aoTocar}
      disabled={desabilitado || carregando}
      accessibilityRole="button"
      accessibilityState={{ disabled: desabilitado || carregando, busy: carregando }}
      style={({ pressed }) => [
        estilos.botao,
        principal ? estilos.botaoPrincipal : estilos.botaoSecundario,
        (desabilitado || carregando) && estilos.desabilitado,
        pressed && estilos.pressionado,
      ]}
    >
      {carregando ? (
        <ActivityIndicator color={principal ? '#fff' : cores.rosa} />
      ) : (
        <Text style={principal ? estilos.textoPrincipal : estilos.textoSecundario}>{titulo}</Text>
      )}
    </Pressable>
  );
}

export function Aviso({ tipo, texto }: { tipo: 'erro' | 'sucesso' | 'info'; texto: string }) {
  const cor = {
    erro: [cores.erroFundo, cores.erroTexto],
    sucesso: [cores.sucessoFundo, cores.sucessoTexto],
    info: [cores.rosaClaro, cores.texto],
  }[tipo];
  return (
    <Text
      style={[estilos.aviso, { backgroundColor: cor[0], color: cor[1] }]}
      accessibilityRole={tipo === 'erro' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
    >
      {texto}
    </Text>
  );
}

export function Rotulo({ children }: { children: ReactNode }) {
  return <Text style={estilos.rotulo}>{children}</Text>;
}

export function ErroDoCampo({ texto }: { texto: string | undefined }) {
  if (!texto) return null;
  return (
    <Text style={estilos.erroDoCampo} accessibilityRole="alert" accessibilityLiveRegion="polite">
      {texto}
    </Text>
  );
}

export function CampoDeTexto({
  rotulo,
  erro,
  ajuda,
  multilinha = false,
  ...resto
}: TextInputProps & { rotulo: string; erro?: string | undefined; ajuda?: string; multilinha?: boolean }) {
  return (
    <View style={estilos.campo}>
      <Rotulo>{rotulo}</Rotulo>
      <TextInput
        accessibilityLabel={rotulo}
        accessibilityHint={ajuda}
        placeholderTextColor={cores.textoSuave}
        multiline={multilinha}
        style={[estilos.entrada, multilinha && estilos.entradaMultilinha, erro ? estilos.entradaComErro : null]}
        {...resto}
      />
      {erro ? <ErroDoCampo texto={erro} /> : ajuda ? <Text style={estilos.ajuda}>{ajuda}</Text> : null}
    </View>
  );
}

/** Escolha única em "chips": substitui a caixa de seleção, que o React Native não tem. */
export function Opcoes<V extends string>({
  rotulo,
  opcoes,
  valor,
  aoEscolher,
  erro,
}: {
  rotulo: string;
  opcoes: readonly { valor: V; rotulo: string }[];
  valor: V | null;
  aoEscolher: (valor: V) => void;
  erro?: string | undefined;
}) {
  return (
    <View style={estilos.campo}>
      <Rotulo>{rotulo}</Rotulo>
      <View style={estilos.opcoes} accessibilityRole="radiogroup" accessibilityLabel={rotulo}>
        {opcoes.map((opcao) => {
          const escolhida = opcao.valor === valor;
          return (
            <Pressable
              key={opcao.valor}
              onPress={() => aoEscolher(opcao.valor)}
              accessibilityRole="radio"
              accessibilityState={{ checked: escolhida }}
              style={[estilos.opcao, escolhida && estilos.opcaoEscolhida]}
            >
              <Text style={[estilos.textoDaOpcao, escolhida && estilos.textoDaOpcaoEscolhida]}>{opcao.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
      <ErroDoCampo texto={erro} />
    </View>
  );
}

/** Confirmação liga/desliga (ex.: maioridade no cadastro de potencial): o React Native não tem checkbox. */
export function Confirmacao({
  texto,
  valor,
  aoMudar,
  erro,
  ajuda,
}: {
  texto: string;
  valor: boolean;
  aoMudar: (valor: boolean) => void;
  erro?: string | undefined;
  ajuda?: string;
}) {
  return (
    <View style={estilos.campo}>
      <View style={estilos.confirmacao}>
        <Switch
          value={valor}
          onValueChange={aoMudar}
          accessibilityLabel={texto}
          accessibilityHint={ajuda}
          trackColor={{ true: cores.rosa, false: cores.borda }}
          thumbColor={cores.superficie}
        />
        <Text style={estilos.textoDaConfirmacao}>{texto}</Text>
      </View>
      {erro ? <ErroDoCampo texto={erro} /> : ajuda ? <Text style={estilos.ajuda}>{ajuda}</Text> : null}
    </View>
  );
}

/** Selo colorido (etapa, retorno atrasado). */
export function Selo({ texto, tipo }: { texto: string; tipo: 'neutro' | 'destaque' | 'alerta' | 'sucesso' }) {
  const cor = {
    neutro: [cores.neutroFundo, cores.neutroTexto],
    destaque: [cores.rosaClaro, cores.rosa],
    alerta: [cores.alertaFundo, cores.alertaTexto],
    sucesso: [cores.sucessoFundo, cores.sucessoTexto],
  }[tipo];
  return <Text style={[estilos.selo, { backgroundColor: cor[0], color: cor[1] }]}>{texto}</Text>;
}

export function Cartao({ children }: { children: ReactNode }) {
  return <View style={estilos.cartao}>{children}</View>;
}

export function TituloDaSecao({ children }: { children: ReactNode }) {
  return (
    <Text style={estilos.tituloDaSecao} accessibilityRole="header">
      {children}
    </Text>
  );
}

export const estilos = StyleSheet.create({
  botao: { borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center', minHeight: 46 },
  botaoPrincipal: { backgroundColor: cores.rosa },
  botaoSecundario: { backgroundColor: cores.rosaClaro },
  textoPrincipal: { color: '#fff', fontWeight: '800' },
  textoSecundario: { color: cores.rosa, fontWeight: '800' },
  desabilitado: { opacity: 0.6 },
  pressionado: { opacity: 0.85 },
  aviso: { padding: 10, borderRadius: 8, marginBottom: 10, overflow: 'hidden' },
  campo: { marginBottom: 14 },
  rotulo: { fontWeight: '700', color: cores.texto, marginBottom: 6 },
  entrada: {
    backgroundColor: cores.superficie,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: cores.texto,
    fontSize: 16,
  },
  entradaMultilinha: { minHeight: 80, textAlignVertical: 'top' },
  entradaComErro: { borderColor: cores.erroTexto },
  erroDoCampo: { color: cores.erroTexto, marginTop: 4 },
  ajuda: { color: cores.textoSuave, marginTop: 4, fontSize: 12 },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcao: {
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: cores.superficie,
  },
  opcaoEscolhida: { backgroundColor: cores.rosa, borderColor: cores.rosa },
  textoDaOpcao: { color: cores.texto, fontWeight: '600' },
  textoDaOpcaoEscolhida: { color: '#fff' },
  confirmacao: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  textoDaConfirmacao: { flex: 1, color: cores.texto, fontWeight: '600' },
  selo: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 10,
    fontSize: 12,
    fontWeight: '800',
    overflow: 'hidden',
  },
  cartao: {
    backgroundColor: cores.superficie,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  tituloDaSecao: { fontSize: 16, fontWeight: '800', color: cores.texto, marginBottom: 10 },
  tela: { padding: 16, paddingBottom: 40 },
  textoSuave: { color: cores.textoSuave },
});
