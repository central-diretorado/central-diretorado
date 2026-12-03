import {
  ROTULOS_DOS_TIPOS_DE_COMPROMISSO,
  TIPOS_DE_COMPROMISSO,
  hojeNoFuso,
  type Compromisso,
  type Pagina,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../componentes/ui.module.css';
import {
  ROTULOS_DAS_VISOES,
  VISOES,
  consultaDoPeriodo,
  deslocar,
  diasDoPeriodo,
  enderecoDaAgenda,
  juntarPaginas,
  lerFiltrosDaAgenda,
  paginasParaBuscar,
  periodoDaVisao,
  porDia,
  rotuloDoPeriodo,
  type FiltrosDaAgenda,
  type Visao,
} from '../../../lib/agenda';
import { buscarNaApi } from '../../../lib/api-servidor';
import { lerChaveDoVinculo, nomesDosVinculos, pessoasDaUnidade, vinculosDas } from '../../../lib/referencias';
import { exigirSessao } from '../../../lib/sessao';
import estilos from './agenda.module.css';
import { CompromissosDoVinculo } from './CompromissosDoVinculo';
import { DiasDaAgenda, MesDaAgenda } from './VisoesDaAgenda';

export const metadata: Metadata = { title: 'Agenda' };

const NAVEGACAO: Readonly<Record<Visao, { anterior: string; proximo: string }>> = {
  dia: { anterior: 'Dia anterior', proximo: 'Próximo dia' },
  semana: { anterior: 'Semana anterior', proximo: 'Próxima semana' },
  mes: { anterior: 'Mês anterior', proximo: 'Próximo mês' },
};

/**
 * Tela 08 — Agenda: os compromissos da unidade por dia, semana (padrão) ou mês, a partir de hoje no fuso da
 * unidade. Navegação, visões e filtros são links e formulário GET: funcionam sem JavaScript.
 *
 * Com `?vinculo=tipo:id` (o "Ver todos" do perfil), a tela vira a lista completa dos compromissos daquela
 * consultora ou daquele potencial.
 */
export default async function PaginaAgenda({ searchParams }: PageProps<'/agenda'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ compromisso: ['ler'] })) notFound();

  const parametros = await searchParams;
  const hoje = hojeNoFuso();
  const filtros = lerFiltrosDaAgenda(parametros, hoje);
  const vinculo = lerChaveDoVinculo(typeof parametros['vinculo'] === 'string' ? parametros['vinculo'] : undefined);
  if (vinculo) {
    return <CompromissosDoVinculo sessao={sessao} vinculo={vinculo} filtros={filtros} parametros={parametros} />;
  }

  const periodo = periodoDaVisao(filtros.visao, filtros.dia);
  // Na grade do mês aparecem só horário e título: responsável e vínculo ficam para as visões de dia e semana.
  const comDetalhes = filtros.visao !== 'mes';
  const [primeira, pessoas] = await Promise.all([
    buscarNaApi<Pagina<Compromisso>>(consultaDoPeriodo(filtros, periodo, 1)),
    comDetalhes ? pessoasDaUnidade(sessao) : [],
  ]);
  // Período com mais de 100 compromissos: busca o resto (até 5 páginas), cada página uma requisição à API.
  const demais = await Promise.all(
    Array.from({ length: paginasParaBuscar(primeira.total) - 1 }, (_, indice) =>
      buscarNaApi<Pagina<Compromisso>>(consultaDoPeriodo(filtros, periodo, indice + 2)),
    ),
  );
  const { itens, incompleto } = juntarPaginas([primeira, ...demais]);
  const nomes = comDetalhes ? await nomesDosVinculos(sessao, vinculosDas(itens)) : new Map<string, string>();

  const endereco = (mudancas: Partial<FiltrosDaAgenda>) => enderecoDaAgenda({ ...filtros, ...mudancas });
  const podeCriar = sessao.pode({ compromisso: ['criar'] });
  // "+ Novo compromisso" já chega com um dia: hoje, se ele está na tela; senão, o dia de referência.
  const diaSugerido = hoje >= periodo.de && hoje <= periodo.ate ? hoje : filtros.dia;
  const rotulo = rotuloDoPeriodo(filtros.visao, filtros.dia);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Agenda</h1>
          <p className={ui.subtitulo}>
            Entrevistas de início, apresentações, treinamentos, retornos e reuniões da unidade.
          </p>
        </div>
        {podeCriar ? (
          <Link className={ui.botao} href={`/agenda/novo?dia=${diaSugerido}`}>
            + Novo compromisso
          </Link>
        ) : null}
      </div>

      <form className={`${ui.filtros} ${ui.filtrosAmplos}`} method="get" role="search">
        <input type="hidden" name="visao" value={filtros.visao} />
        <input type="hidden" name="dia" value={filtros.dia} />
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
          <label className={ui.rotulo} htmlFor="responsavel">
            Responsável
          </label>
          <select className={ui.entrada} id="responsavel" name="responsavel" defaultValue={filtros.meus ? 'eu' : ''}>
            <option value="">Todas as pessoas</option>
            <option value="eu">Só os meus</option>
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

      <div className={estilos.barra}>
        <nav className={ui.acoes} aria-label="Período">
          <Link className={ui.botaoSecundario} href={endereco({ dia: deslocar(filtros.visao, filtros.dia, -1) })}>
            {NAVEGACAO[filtros.visao].anterior}
          </Link>
          <Link className={ui.botaoSecundario} href={enderecoDaAgenda({ ...filtros, dia: undefined })}>
            Hoje
          </Link>
          <Link className={ui.botaoSecundario} href={endereco({ dia: deslocar(filtros.visao, filtros.dia, 1) })}>
            {NAVEGACAO[filtros.visao].proximo}
          </Link>
        </nav>
        <h2 className={estilos.periodo}>{rotulo}</h2>
        <nav className={ui.acoes} aria-label="Visão">
          {VISOES.map((visao) => (
            <Link
              key={visao}
              className={visao === filtros.visao ? ui.botao : ui.botaoSecundario}
              href={endereco({ visao })}
              aria-current={visao === filtros.visao ? 'true' : undefined}
            >
              {ROTULOS_DAS_VISOES[visao]}
            </Link>
          ))}
        </nav>
      </div>

      {incompleto ? (
        <div className={ui.alertaInfo} role="status">
          Este período tem mais de 500 compromissos, e só os primeiros aparecem. Use a visão de dia ou os filtros para
          ver os outros.
        </div>
      ) : null}

      {filtros.visao === 'mes' ? (
        <MesDaAgenda
          dias={diasDoPeriodo(periodo)}
          referencia={filtros.dia}
          rotulo={rotulo}
          hoje={hoje}
          compromissos={porDia(itens)}
          enderecoDoDia={(dia) => endereco({ visao: 'dia', dia })}
        />
      ) : (
        <DiasDaAgenda
          dias={diasDoPeriodo(periodo)}
          hoje={hoje}
          compromissos={porDia(itens)}
          pessoas={pessoas}
          nomes={nomes}
          comCabecalho={filtros.visao === 'semana'}
          podeCriar={podeCriar}
        />
      )}
    </>
  );
}
