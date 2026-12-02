/**
 * Papel da pessoa na unidade ativa, para o app decidir o que MOSTRAR (botões, módulos).
 * Quem decide o acesso é sempre a API: mostrar um botão não dá permissão, e escondê-lo não protege nada.
 * O mapa de papéis é o mesmo da API e da web (packages/contratos/src/permissoes.ts).
 */
import { papelTemPermissao, type Permissao } from '@central/contratos';
import { useEffect, useState } from 'react';
import { authCliente } from './auth-cliente';

export interface Permissoes {
  carregando: boolean;
  pode: (permissao: Permissao) => boolean;
}

export function usePermissoes(): Permissoes {
  // undefined = ainda carregando; null = sem papel na unidade (ou falha): não mostra nada que exija papel.
  const [papel, setPapel] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let ativo = true;
    authCliente.organization.getActiveMember().then(
      ({ data }) => {
        if (ativo) setPapel(data?.role ?? null);
      },
      () => {
        if (ativo) setPapel(null);
      },
    );
    return () => {
      ativo = false;
    };
  }, []);

  return { carregando: papel === undefined, pode: (permissao) => papelTemPermissao(papel, permissao) };
}
