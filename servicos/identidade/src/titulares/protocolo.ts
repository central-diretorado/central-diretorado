/**
 * Protocolo do pedido de titular (ADR 0032): o dia do registro no fuso da unidade (AAAAMMDD) e 6 caracteres sem os
 * que se confundem (0/O, 1/I). Vai na resposta à titular e prova o atendimento sem guardar o que foi apagado.
 */
import { randomInt } from 'node:crypto';

/** As letras e os números do `protocoloSchema` (`[A-HJ-NP-Z2-9]`). */
const CARACTERES_DO_PROTOCOLO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** `dia` no formato AAAA-MM-DD (o `hojeNoFuso`). O sorteio usa o gerador criptográfico: o protocolo não é adivinhável. */
export function gerarProtocolo(dia: string): string {
  const sufixo = Array.from(
    { length: 6 },
    () => CARACTERES_DO_PROTOCOLO[randomInt(CARACTERES_DO_PROTOCOLO.length)],
  ).join('');
  return `${dia.replaceAll('-', '')}-${sufixo}`;
}
