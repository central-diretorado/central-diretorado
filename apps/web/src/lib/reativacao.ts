/**
 * Apoio das telas de reativação (tela 04) que não depende do React, para ficar testável (reativacao.spec.ts).
 */

/**
 * Lê a lista de status digitada na configuração ("P1, P2 p3"): separa por vírgula, ponto e vírgula ou espaço e
 * descarta os vazios. A normalização (maiúsculas, sem repetição, em ordem) e a validação ficam no schema do
 * contrato, que a API aplica de novo.
 */
export function lerListaDeStatus(texto: string): string[] {
  return texto
    .split(/[\s,;]+/)
    .map((parte) => parte.trim())
    .filter(Boolean);
}
