/**
 * Escolha de uma consultora da unidade com busca por nome (lista curta, pensada para o celular).
 * A lista vem da API, já restrita à unidade; a API confere de novo a consultora escolhida.
 */
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { cores } from '../lib/tema';
import { ErroDoCampo, Rotulo, estilos } from './ui';

const MAXIMO_NA_LISTA = 6;

export function EscolherConsultora({
  rotulo,
  consultoras,
  selecionada,
  aoEscolher,
  rotuloDeNenhuma,
  erro,
}: {
  rotulo: string;
  consultoras: readonly { id: string; nome: string }[];
  selecionada: string | null;
  aoEscolher: (id: string | null) => void;
  /** Se informado, oferece a opção "nenhuma" (campo opcional). */
  rotuloDeNenhuma?: string;
  erro?: string | undefined;
}) {
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const encontradas = consultoras.filter((c) => c.nome.toLocaleLowerCase('pt-BR').includes(termo));
  const visiveis = encontradas.slice(0, MAXIMO_NA_LISTA);
  const escolhida = consultoras.find((c) => c.id === selecionada);
  if (escolhida && !visiveis.some((c) => c.id === escolhida.id)) visiveis.unshift(escolhida);

  const linha = (id: string | null, nome: string) => {
    const marcada = id === selecionada;
    return (
      <Pressable
        key={id ?? 'nenhuma'}
        onPress={() => aoEscolher(id)}
        accessibilityRole="radio"
        accessibilityState={{ checked: marcada }}
        style={{
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: 8,
          backgroundColor: marcada ? cores.rosaClaro : 'transparent',
        }}
      >
        <Text style={{ color: marcada ? cores.rosa : cores.texto, fontWeight: marcada ? '800' : '400' }}>
          {marcada ? '● ' : '○ '}
          {nome}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={estilos.campo}>
      <Rotulo>{rotulo}</Rotulo>
      <TextInput
        value={busca}
        onChangeText={setBusca}
        placeholder="Buscar pelo nome"
        placeholderTextColor={cores.textoSuave}
        accessibilityLabel={`${rotulo}: buscar pelo nome`}
        style={[estilos.entrada, { marginBottom: 6 }]}
      />
      <View accessibilityRole="radiogroup" accessibilityLabel={rotulo}>
        {rotuloDeNenhuma ? linha(null, rotuloDeNenhuma) : null}
        {visiveis.map((consultora) => linha(consultora.id, consultora.nome))}
        {encontradas.length === 0 ? <Text style={estilos.ajuda}>Nenhuma consultora com esse nome.</Text> : null}
        {encontradas.length > MAXIMO_NA_LISTA ? (
          <Text style={estilos.ajuda}>Mais {encontradas.length - MAXIMO_NA_LISTA}: refine a busca.</Text>
        ) : null}
      </View>
      <ErroDoCampo texto={erro} />
    </View>
  );
}
