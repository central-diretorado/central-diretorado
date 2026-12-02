/**
 * Campo de data sem dependência nativa: atalhos ("Hoje", "Amanhã", "+1 semana") e o campo digitado
 * em DD/MM/AAAA, com as barras inseridas sozinhas. O formulário guarda o TEXTO e converte ao enviar
 * (`lerDiaDigitado`), assim uma data incompleta vira erro do campo, nunca uma data errada.
 */
import { formatarDia, hojeNoFuso, lerDiaDigitado, mascararData, somarDias } from '@central/contratos';
import { Pressable, Text, TextInput, View } from 'react-native';
import { cores } from '../lib/tema';
import { ErroDoCampo, Rotulo, estilos } from './ui';

export interface AtalhoDeData {
  rotulo: string;
  /** Dias a partir de hoje (0 = hoje). `null` = limpar o campo. */
  dias: number | null;
}

export function CampoDeData({
  rotulo,
  texto,
  aoMudar,
  atalhos,
  erro,
}: {
  rotulo: string;
  texto: string;
  aoMudar: (texto: string) => void;
  atalhos: readonly AtalhoDeData[];
  erro?: string | undefined;
}) {
  return (
    <View style={estilos.campo}>
      <Rotulo>{rotulo}</Rotulo>
      <View style={[estilos.opcoes, { marginBottom: 8 }]}>
        {atalhos.map((atalho) => {
          const valor = atalho.dias === null ? '' : formatarDia(somarDias(hojeNoFuso(), atalho.dias));
          const escolhido = valor === texto;
          return (
            <Pressable
              key={atalho.rotulo}
              onPress={() => aoMudar(valor)}
              accessibilityRole="button"
              accessibilityLabel={`${rotulo}: ${atalho.rotulo}`}
              style={[estilos.opcao, escolhido && estilos.opcaoEscolhida]}
            >
              <Text style={[estilos.textoDaOpcao, escolhido && estilos.textoDaOpcaoEscolhida]}>{atalho.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={texto}
        onChangeText={(novo) => aoMudar(mascararData(novo))}
        placeholder="DD/MM/AAAA"
        placeholderTextColor={cores.textoSuave}
        keyboardType="number-pad"
        maxLength={10}
        accessibilityLabel={`${rotulo}, no formato dia, mês e ano`}
        style={[estilos.entrada, erro ? estilos.entradaComErro : null]}
      />
      <ErroDoCampo texto={erro} />
    </View>
  );
}

/** Converte o texto do campo para o formato do contrato: vazio = null; data que não existe = erro. */
export function lerCampoDeData(texto: string): { valor: string | null; erro?: string } {
  if (!texto.trim()) return { valor: null };
  const valor = lerDiaDigitado(texto);
  return valor ? { valor } : { valor: null, erro: 'Data inválida. Use DD/MM/AAAA.' };
}
