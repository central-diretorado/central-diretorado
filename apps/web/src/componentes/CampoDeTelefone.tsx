'use client';

/**
 * Campo de telefone com máscara na digitação: "(11) 91234-5678". A máscara vem de `mascararTelefone`
 * (@central/contratos), a mesma do app; o `telefoneSchema` tira a máscara e guarda só os dígitos.
 * Um telefone antigo fora do formato aparece como foi gravado, até alguém editar o campo.
 * O código do país ("5511912345678" ou "+55 11 91234-5678") só sai quando o número é colado inteiro, com o campo
 * vazio ou todo selecionado (`mascararTelefoneColado`). Na digitação, e na colagem de um pedaço, nenhum dígito sai.
 */
import { formatarTelefone, mascararTelefone, mascararTelefoneColado } from '@central/contratos';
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
      onPaste={(evento) => {
        const campo = evento.currentTarget;
        // Só o valor inteiro: colar no meio do número segue o caminho da digitação (onChange).
        if (campo.selectionStart !== 0 || campo.selectionEnd !== campo.value.length) return;
        evento.preventDefault();
        setValor(mascararTelefoneColado(evento.clipboardData.getData('text')));
      }}
      erro={erro}
      maxLength={20}
      ajuda="Com DDD."
    />
  );
}
