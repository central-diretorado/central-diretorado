import { ROTULOS_DAS_ETAPAS, type EtapaDoPotencial as Etapa } from '@central/contratos';
import { Selo } from './ui';

const TIPOS: Record<Etapa, 'neutro' | 'destaque' | 'alerta' | 'sucesso'> = {
  novo_contato: 'neutro',
  abordado: 'neutro',
  interessado: 'destaque',
  apresentacao: 'destaque',
  follow_up: 'alerta',
  inicio: 'sucesso',
  arquivado: 'neutro',
};

/** Selo da etapa do funil, com as mesmas cores da web. */
export function EtapaDoPotencial({ etapa }: { etapa: Etapa }) {
  return <Selo texto={ROTULOS_DAS_ETAPAS[etapa]} tipo={TIPOS[etapa]} />;
}

export function SeloAtrasado() {
  return <Selo texto="Retorno atrasado" tipo="alerta" />;
}
