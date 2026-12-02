/** Cadastrar potencial no app. */
import { router } from 'expo-router';
import { ScrollView } from 'react-native';
import { FormularioPotencial } from '../../../componentes/FormularioPotencial';
import { Aviso, estilos } from '../../../componentes/ui';
import { useConsultorasAtivas } from '../../../lib/consultoras';
import { usePermissoes } from '../../../lib/permissoes';

export default function NovoPotencial() {
  const { carregando, pode } = usePermissoes();
  const { consultoras } = useConsultorasAtivas(pode({ consultora: ['ler'] }));

  return (
    <ScrollView contentContainerStyle={estilos.tela} keyboardShouldPersistTaps="handled">
      {!carregando && !pode({ potencial: ['criar'] }) ? (
        <Aviso tipo="erro" texto="Seu papel nesta unidade não permite cadastrar potenciais." />
      ) : (
        <FormularioPotencial
          consultoras={consultoras}
          // replace: voltar da página do potencial leva à lista, não ao formulário vazio.
          aoSalvar={(potencial) => router.replace(`/potenciais/${potencial.id}`)}
        />
      )}
    </ScrollView>
  );
}
