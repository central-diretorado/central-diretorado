import Link from 'next/link';
import { ariaSortDa, linkDeOrdenacao, type Ordenacao } from '../lib/ordenacao';
import ui from './ui.module.css';

interface Propriedades<Coluna extends string> {
  rotulo: string;
  /** Uma das colunas da lista (`COLUNAS_ORDENAVEIS_*`): coluna que a API não ordena não compila. */
  coluna: NoInfer<Coluna>;
  /** Caminho da tela (ex.: "/consultoras"). */
  caminho: string;
  /** A consulta da página (filtros), sem a ordenação: o link mantém os filtros e volta à página 1. */
  consulta: URLSearchParams;
  ordenacao: Ordenacao<Coluna>;
  className?: string | undefined;
}

/** Campos escondidos do formulário de filtros: filtrar de novo não desfaz a ordenação escolhida no cabeçalho. */
export function CamposDaOrdenacao({ ordenacao }: { ordenacao: Ordenacao }) {
  if (ordenacao.ordenarPor === undefined) return null;
  return (
    <>
      <input type="hidden" name="ordenarPor" value={ordenacao.ordenarPor} />
      <input type="hidden" name="sentido" value={ordenacao.sentido} />
    </>
  );
}

/**
 * Cabeçalho de coluna que ordena a lista no servidor. É um link, então funciona sem JavaScript e a URL ordenada pode
 * ser copiada. A seta mostra a coluna e o sentido; o `aria-sort` diz o mesmo ao leitor de tela.
 */
export function CabecalhoOrdenavel<Coluna extends string>({
  rotulo,
  coluna,
  caminho,
  consulta,
  ordenacao,
  className,
}: Propriedades<Coluna>) {
  const ordem = ariaSortDa(coluna, ordenacao);
  const seta = ordem === 'ascending' ? '▲' : ordem === 'descending' ? '▼' : '↕';
  return (
    <th scope="col" aria-sort={ordem} className={className}>
      <Link className={ui.cabecalhoOrdenavel} href={linkDeOrdenacao(caminho, consulta, coluna, ordenacao)}>
        {rotulo}{' '}
        <span aria-hidden="true" className={ordem ? undefined : ui.setaInativa}>
          {seta}
        </span>
        <span className="somente-leitor-de-tela">
          {ordem === 'ascending' ? ' (em ordem crescente; clique para inverter)' : ''}
          {ordem === 'descending' ? ' (em ordem decrescente; clique para inverter)' : ''}
          {ordem ? '' : ' (clique para ordenar)'}
        </span>
      </Link>
    </th>
  );
}
