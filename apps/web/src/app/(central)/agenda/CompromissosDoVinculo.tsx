/**
 * Todos os compromissos de uma consultora ou de um potencial (o "Ver todos" do perfil): os marcados e os
 * passados, do mais recente para trás, em páginas de 20. Componente de servidor da página da agenda.
 */
import {
  ROTULOS_DOS_TIPOS_DE_COMPROMISSO,
  TIPOS_DE_COMPROMISSO,
  formatarDia,
  type Compromisso,
  type Pagina,
  type Vinculo,
} from '@central/contratos';
import Link from 'next/link';
import { ChipDoTipo, SeloCancelado } from '../../../componentes/Compromisso';
import ui from '../../../componentes/ui.module.css';
import { formatarHorario, type FiltrosDaAgenda } from '../../../lib/agenda';
import { buscarNaApi } from '../../../lib/api-servidor';
import {
  NOME_INDISPONIVEL,
  chaveDoVinculo,
  enderecoDoVinculo,
  nomeDoResponsavel,
  nomeDoVinculo,
  nomesDosVinculos,
  pessoasDaUnidade,
} from '../../../lib/referencias';
import type { SessaoDaCentral } from '../../../lib/sessao';

interface Propriedades {
  sessao: SessaoDaCentral;
  vinculo: Vinculo;
  /** Só a situação e o tipo valem aqui; visão e dia são do calendário. */
  filtros: FiltrosDaAgenda;
  parametros: Record<string, string | string[] | undefined>;
}

export async function CompromissosDoVinculo({ sessao, vinculo, filtros, parametros }: Propriedades) {
  const textoDaPagina = typeof parametros['pagina'] === 'string' ? parametros['pagina'] : '';
  // A API aceita até a página 100.000; acima disso, a lista abre vazia em vez de dar erro.
  const pagina = Math.min(100_000, Math.max(1, Number.parseInt(textoDaPagina, 10) || 1));
  const consulta = new URLSearchParams({
    vinculoTipo: vinculo.tipo,
    vinculoId: vinculo.id,
    estado: filtros.estado,
    ordem: 'decrescente',
    pagina: String(pagina),
    tamanhoPagina: '20',
  });
  if (filtros.tipo) consulta.set('tipo', filtros.tipo);
  const [resultado, pessoas, nomes] = await Promise.all([
    buscarNaApi<Pagina<Compromisso>>(`/api/agenda?${consulta.toString()}`),
    pessoasDaUnidade(sessao),
    nomesDosVinculos(sessao, [vinculo]),
  ]);

  const chave = chaveDoVinculo(vinculo);
  const nome = nomeDoVinculo(vinculo, nomes);
  // Sem o nome (equipe fora do ar, ou ID que não é da unidade), o título fica genérico e o aviso vai no link.
  const titulo = nomes.has(chave) && nome !== NOME_INDISPONIVEL ? `Compromissos de ${nome}` : 'Compromissos';
  const totalDePaginas = Math.max(1, Math.ceil(resultado.total / resultado.tamanhoPagina));
  const linkDaPagina = (numero: number) => {
    const proxima = new URLSearchParams({ vinculo: chave, estado: filtros.estado, pagina: String(numero) });
    if (filtros.tipo) proxima.set('tipo', filtros.tipo);
    return `/agenda?${proxima.toString()}`;
  };

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{titulo}</h1>
          <p className={ui.subtitulo}>
            <Link href="/agenda">Agenda</Link> / <Link href={enderecoDoVinculo(vinculo)}>{nome}</Link>
          </p>
        </div>
        {sessao.pode({ compromisso: ['criar'] }) ? (
          <Link className={ui.botao} href={`/agenda/novo?vinculo=${encodeURIComponent(chave)}`}>
            + Novo compromisso
          </Link>
        ) : null}
      </div>

      <form className={`${ui.filtros} ${ui.filtrosAmplos}`} method="get" role="search">
        <input type="hidden" name="vinculo" value={chave} />
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="tipo">
            Tipo
          </label>
          <select className={ui.entrada} id="tipo" name="tipo" defaultValue={filtros.tipo ?? ''}>
            <option value="">Todos</option>
            {TIPOS_DE_COMPROMISSO.map((tipo) => (
              <option key={tipo} value={tipo}>
                {ROTULOS_DOS_TIPOS_DE_COMPROMISSO[tipo]}
              </option>
            ))}
          </select>
        </div>
        <div className={ui.campo}>
          <label className={ui.rotulo} htmlFor="estado">
            Situação
          </label>
          <select className={ui.entrada} id="estado" name="estado" defaultValue={filtros.estado}>
            <option value="agendado">Agendados</option>
            <option value="cancelado">Cancelados</option>
            <option value="todos">Todos</option>
          </select>
        </div>
        <button className={ui.botaoSecundario} type="submit">
          Filtrar
        </button>
      </form>

      <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <th scope="col">Dia</th>
              <th scope="col">Horário</th>
              <th scope="col">Compromisso</th>
              <th scope="col" className={ui.colunaOpcional}>
                Tipo
              </th>
              <th scope="col" className={ui.colunaOpcional}>
                Responsável
              </th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={6}>
                  Nenhum compromisso encontrado com esses filtros.
                </td>
              </tr>
            ) : (
              resultado.itens.map((compromisso) => (
                <tr key={compromisso.id}>
                  <td>{formatarDia(compromisso.data)}</td>
                  <td>{formatarHorario(compromisso)}</td>
                  <td className={ui.textoLivre}>
                    {compromisso.titulo}
                    {compromisso.estado === 'cancelado' ? (
                      <>
                        {' '}
                        <SeloCancelado />
                      </>
                    ) : null}
                  </td>
                  <td className={ui.colunaOpcional}>
                    <ChipDoTipo tipo={compromisso.tipo} />
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                    {nomeDoResponsavel(compromisso.responsavelId, pessoas)}
                  </td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/agenda/${compromisso.id}`}>
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <nav className={ui.paginacao} aria-label="Paginação">
        <span>
          {resultado.total} {resultado.total === 1 ? 'compromisso' : 'compromissos'} · página {resultado.pagina} de{' '}
          {totalDePaginas}
        </span>
        <span className={ui.acoes}>
          {pagina > 1 ? (
            <Link className={ui.botaoSecundario} href={linkDaPagina(pagina - 1)}>
              Anterior
            </Link>
          ) : null}
          {pagina < totalDePaginas ? (
            <Link className={ui.botaoSecundario} href={linkDaPagina(pagina + 1)}>
              Próxima
            </Link>
          ) : null}
        </span>
      </nav>
    </>
  );
}
