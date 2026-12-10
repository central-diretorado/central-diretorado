import { ROTULOS_DOS_PAPEIS } from '@central/contratos';
import { BotaoSair } from '../../componentes/BotaoSair';
import { Menu, type ItemDoMenu } from '../../componentes/Menu';
import { exigirSessao } from '../../lib/sessao';
import estilos from './layout.module.css';

/** Área logada: confere sessão e unidade NA API a cada requisição (ver lib/sessao.ts). */
export default async function LayoutDaCentral({ children }: LayoutProps<'/'>) {
  const sessao = await exigirSessao();

  const itens: ItemDoMenu[] = [
    { rotulo: 'Painel', href: '/' },
    ...(sessao.pode({ consultora: ['ler'] }) ? [{ rotulo: 'Consultoras', href: '/consultoras' }] : []),
    ...(sessao.pode({ potencial: ['ler'] }) ? [{ rotulo: 'Potenciais', href: '/potenciais' }] : []),
    ...(sessao.pode({ reativacao: ['ler'] }) ? [{ rotulo: 'Reativação', href: '/reativacao' }] : []),
    ...(sessao.pode({ cliente: ['ler'] })
      ? [{ rotulo: 'Clientes e vendas', href: '/clientes', tambem: ['/vendas'] }]
      : sessao.pode({ venda: ['ler'] })
        ? [{ rotulo: 'Clientes e vendas', href: '/vendas' }]
        : []),
    { rotulo: 'Passo a passo' },
    ...(sessao.pode({ tarefa: ['ler'] }) ? [{ rotulo: 'Tarefas', href: '/tarefas' }] : []),
    ...(sessao.pode({ compromisso: ['ler'] }) ? [{ rotulo: 'Agenda', href: '/agenda' }] : []),
    ...(sessao.pode({ curso: ['ler'] }) ? [{ rotulo: 'Universidade MK', href: '/universidade' }] : []),
    ...(sessao.pode({ trilha: ['ler'] }) ? [{ rotulo: 'Trilhas individuais', href: '/trilhas' }] : []),
    ...(sessao.pode({ meta: ['ler'] }) ? [{ rotulo: 'Metas', href: '/metas' }] : []),
  ];
  const itensDeGestao: ItemDoMenu[] = sessao.pode({ equipe: ['ler'] })
    ? [{ rotulo: 'Equipe e acessos', href: '/equipe' }]
    : [];

  return (
    <div className={estilos.estrutura}>
      <aside className={estilos.lateral}>
        <div className={estilos.logo}>
          CENTRAL
          <span>DO DIRETORADO</span>
        </div>
        <Menu itens={itens} itensDeGestao={itensDeGestao} />
        <div className={estilos.rodape}>
          <strong>{sessao.unidade.nome}</strong>
          Gestão independente
        </div>
      </aside>
      <div className={estilos.principal}>
        <header className={estilos.topo}>
          <span>{sessao.unidade.nome}</span>
          <div className={estilos.usuario}>
            <span>
              {sessao.usuario.nome} · {sessao.papel ? ROTULOS_DOS_PAPEIS[sessao.papel] : 'Sem papel'}
            </span>
            <BotaoSair />
          </div>
        </header>
        <main className={estilos.conteudo} id="conteudo">
          {children}
        </main>
      </div>
    </div>
  );
}
