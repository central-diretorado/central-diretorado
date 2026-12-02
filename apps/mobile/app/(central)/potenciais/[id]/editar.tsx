/** Editar os dados de um potencial no app (o funil convertido é somente leitura). */
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { FormularioPotencial } from '../../../../componentes/FormularioPotencial';
import { Aviso, estilos } from '../../../../componentes/ui';
import { useConsultorasAtivas } from '../../../../lib/consultoras';
import { usePermissoes } from '../../../../lib/permissoes';
import { usePotencial } from '../../../../lib/potenciais';
import { cores } from '../../../../lib/tema';

export default function EditarPotencial() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { potencial, erro, carregando } = usePotencial(id);
  const { pode } = usePermissoes();
  const { consultoras } = useConsultorasAtivas(pode({ consultora: ['ler'] }));

  if (carregando) return <ActivityIndicator style={{ marginTop: 40 }} color={cores.rosa} />;
  if (!potencial) {
    return (
      <View style={estilos.tela}>
        <Aviso tipo="erro" texto={erro ?? 'Potencial não encontrado.'} />
      </View>
    );
  }
  if (potencial.etapa === 'inicio') {
    return (
      <View style={estilos.tela}>
        <Aviso tipo="info" texto="Este potencial já virou consultora. Altere os dados no cadastro dela." />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={estilos.tela}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <FormularioPotencial potencial={potencial} consultoras={consultoras} aoSalvar={() => router.back()} />
    </ScrollView>
  );
}
