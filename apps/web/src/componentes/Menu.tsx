'use client';

/**
 * Menu lateral com os módulos da especificação (telas 01 a 11). Os que ainda não existem aparecem
 * como "em breve" (sem link), para o time e as usuárias enxergarem o mapa completo.
 * Itens que exigem permissão só aparecem para quem a tem (a API continua sendo a barreira real).
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import estilos from '../app/(central)/layout.module.css';

export interface ItemDoMenu {
  rotulo: string;
  href?: string;
  /** Outros caminhos do mesmo módulo, que também marcam o item como atual (ex.: /vendas em "Clientes e vendas"). */
  tambem?: readonly string[];
}

export function Menu({ itens, itensDeGestao }: { itens: ItemDoMenu[]; itensDeGestao: ItemDoMenu[] }) {
  const caminho = usePathname();
  const naSecao = (href: string) =>
    href === '/' ? caminho === '/' : caminho === href || caminho.startsWith(`${href}/`);
  const ativo = (item: ItemDoMenu) => [item.href ?? '', ...(item.tambem ?? [])].some((href) => href && naSecao(href));

  const renderizar = (item: ItemDoMenu) => (
    <li key={item.rotulo}>
      {item.href ? (
        <Link
          className={ativo(item) ? estilos.itemAtivo : estilos.item}
          href={item.href}
          aria-current={ativo(item) ? 'page' : undefined}
        >
          {item.rotulo}
        </Link>
      ) : (
        <span className={estilos.itemEmBreve} aria-disabled="true">
          {item.rotulo}
          <span className={estilos.emBreve}>em breve</span>
        </span>
      )}
    </li>
  );

  const lista = (
    <>
      <ul className={estilos.menu}>{itens.map(renderizar)}</ul>
      {itensDeGestao.length > 0 ? (
        <>
          <hr className={estilos.separador} />
          <ul className={estilos.menu}>{itensDeGestao.map(renderizar)}</ul>
        </>
      ) : null}
    </>
  );

  return (
    <nav aria-label="Módulos">
      <div className={estilos.menuCompleto}>{lista}</div>
      <details className={estilos.menuCompacto}>
        <summary>Menu</summary>
        {lista}
      </details>
    </nav>
  );
}
