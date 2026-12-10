'use client';

/**
 * Campo de telefone com máscara na digitação: "(11) 91234-5678". A máscara vem de `mascararTelefone`
 * (@central/contratos), a mesma do app; o `telefoneSchema` tira a máscara e guarda só os dígitos.
 * Um telefone antigo fora do formato aparece como foi gravado, até alguém editar o campo.
 */
import { formatarTelefone, mascararTelefone } from '@central/contratos';
import { useState } from 'react';
import { Campo } from './Campo';

interface Propriedades {
  nome: string;
  rotulo: string;
  valorInicial: string | null | undefined;
  erro?: string | undefined;
}

export function CampoDeTelefone({ nome, rotulo, valorInicial, erro }: Propriedades) {
  const [valor, setValor] = useState(valorInicial ? formatarTelefone(valorInicial) : '');
  return (
    <Campo
      nome={nome}
      rotulo={rotulo}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="(11) 91234-5678"
      value={valor}
      onChange={(evento) => setValor(mascararTelefone(evento.currentTarget.value))}
      erro={erro}
      maxLength={20}
      ajuda="Com DDD."
    />
  );
}
