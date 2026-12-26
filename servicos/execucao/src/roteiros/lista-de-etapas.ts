/**
 * Operações sobre a lista de etapas de um roteiro. Cópia das funções das trilhas (servicos/desenvolvimento/src/trilhas/
 * lista-de-etapas.ts): os serviços não importam código um do outro. Funções puras: recebem a lista atual e devolvem
 * uma nova, sem mudar a original. A etapa é achada pelo ID; `undefined` quer dizer "etapa não encontrada".
 */
interface ComId {
  id: string;
}

/** Troca a etapa pelo resultado de `alterar`, na mesma posição. */
export function alterarEtapa<T extends ComId>(
  etapas: readonly T[],
  id: string,
  alterar: (atual: T) => T,
): T[] | undefined {
  const posicao = etapas.findIndex((etapa) => etapa.id === id);
  if (posicao === -1) return undefined;
  return etapas.map((etapa, indice) => (indice === posicao ? alterar(etapa) : etapa));
}

/** Leva a etapa para a posição pedida (1 = primeira). Posição além do fim vira a última. */
export function moverEtapa<T extends ComId>(etapas: readonly T[], id: string, posicao: number): T[] | undefined {
  const atual = etapas.findIndex((etapa) => etapa.id === id);
  if (atual === -1) return undefined;
  const resto = etapas.filter((_, indice) => indice !== atual);
  const destino = Math.min(Math.max(posicao, 1), etapas.length) - 1;
  return [...resto.slice(0, destino), etapas[atual] as T, ...resto.slice(destino)];
}

export function removerEtapa<T extends ComId>(etapas: readonly T[], id: string): T[] | undefined {
  if (!etapas.some((etapa) => etapa.id === id)) return undefined;
  return etapas.filter((etapa) => etapa.id !== id);
}
