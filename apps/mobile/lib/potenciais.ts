/**
 * Carregamento de um potencial pelo ID da rota, usado pela página do potencial e pelas telas de contato,
 * edição e confirmação de início. Recarrega ao voltar para a tela (useFocusEffect).
 */
import { potencialSchema, type Potencial } from '@central/contratos';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ErroDaApi, buscarNaApi, mensagemDaFalha } from './api';

/** O ID vai para a API, que valida de novo; aqui só evita uma chamada inútil com lixo na rota. */
const FORMATO_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EstadoDoPotencial {
  potencial: Potencial | null;
  erro: string | null;
  carregando: boolean;
}

export function usePotencial(id: string | undefined): EstadoDoPotencial & { recarregar: () => Promise<void> } {
  const [estado, setEstado] = useState<EstadoDoPotencial>({ potencial: null, erro: null, carregando: true });

  // setState só nos retornos das promessas (regra react/set-state-in-effect).
  const recarregar = useCallback((): Promise<void> => {
    if (!id || !FORMATO_DE_ID.test(id)) {
      return Promise.resolve().then(() =>
        setEstado({ potencial: null, erro: 'Potencial não encontrado.', carregando: false }),
      );
    }
    return buscarNaApi(`/api/potenciais/${id}`, potencialSchema).then(
      (potencial) => setEstado({ potencial, erro: null, carregando: false }),
      (falha: unknown) =>
        setEstado({
          potencial: null,
          // 404 também para potencial de outra unidade: a API não revela que o ID existe.
          erro:
            falha instanceof ErroDaApi && falha.status === 404 ? 'Potencial não encontrado.' : mensagemDaFalha(falha),
          carregando: false,
        }),
    );
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void recarregar();
    }, [recarregar]),
  );

  return { ...estado, recarregar };
}
