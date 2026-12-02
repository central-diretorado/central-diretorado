/**
 * Consultoras ativas da unidade, para os campos de escolha (quem trouxe, iniciadora, vincular na conversão).
 * Só carrega se a pessoa pode ler consultoras; a API decide de novo.
 */
import { consultoraSchema, paginaSchema } from '@central/contratos';
import { useEffect, useState } from 'react';
import { buscarNaApi } from './api';

const respostaSchema = paginaSchema(consultoraSchema);

export interface OpcoesDeConsultora {
  consultoras: { id: string; nome: string }[];
  erro: string | null;
}

export function useConsultorasAtivas(habilitado: boolean): OpcoesDeConsultora {
  const [estado, setEstado] = useState<OpcoesDeConsultora>({ consultoras: [], erro: null });

  useEffect(() => {
    if (!habilitado) return undefined;
    let ativo = true;
    buscarNaApi('/api/consultoras?situacao=ativas&tamanhoPagina=100', respostaSchema).then(
      (pagina) => {
        if (ativo) setEstado({ consultoras: pagina.itens.map(({ id, nome }) => ({ id, nome })), erro: null });
      },
      () => {
        if (ativo) setEstado({ consultoras: [], erro: 'Não foi possível carregar as consultoras.' });
      },
    );
    return () => {
      ativo = false;
    };
  }, [habilitado]);

  return estado;
}
