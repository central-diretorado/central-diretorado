/**
 * As visões da agenda (componentes de servidor, sem JavaScript no navegador): a lista de dias, usada no dia e na
 * semana, e a grade do mês. Recebem os compromissos já buscados e agrupados por dia.
 */
import type { Compromisso } from '@central/contratos';
import Link from 'next/link';
import { ChipDoTipo, SeloCancelado } from '../../../componentes/Compromisso';
import ui from '../../../componentes/ui.module.css';
import { formatarHorario, rotuloCurtoDoDia, rotuloDoDia } from '../../../lib/agenda';
import { enderecoDoVinculo, nomeDoResponsavel, nomeDoVinculo, type Opcao } from '../../../lib/referencias';
import estilos from './agenda.module.css';

interface PropriedadesDosDias {
  dias: readonly string[];
  hoje: string;
  compromissos: ReadonlyMap<string, Compromisso[]>;
  pessoas: readonly Opcao[];
  nomes: ReadonlyMap<string, string>;
  /** Na visão de dia o título do período já diz o dia: o bloco vai sem cabeçalho. */
  comCabecalho: boolean;
  podeCriar: boolean;
}

/** Dia e semana: um bloco por dia, com os compromissos em ordem de horário (os sem horário primeiro). */
export function DiasDaAgenda({
  dias,
  hoje,
  compromissos,
  pessoas,
  nomes,
  comCabecalho,
  podeCriar,
}: PropriedadesDosDias) {
  return (
    <div className={ui.cartao}>
      {dias.map((dia) => {
        const doDia = compromissos.get(dia) ?? [];
        return (
          <section
            key={dia}
            className={estilos.dia}
            aria-labelledby={comCabecalho ? `dia-${dia}` : undefined}
            aria-label={comCabecalho ? undefined : 'Compromissos do dia'}
          >
            {comCabecalho ? (
              <div className={estilos.cabecalhoDoDia}>
                <h3 className={estilos.tituloDoDia} id={`dia-${dia}`}>
                  {rotuloDoDia(dia)}
                  {dia === hoje ? (
                    <>
                      {' '}
                      <span className={`${ui.chip} ${ui.chipDestaque}`}>Hoje</span>
                    </>
                  ) : null}
                </h3>
                {podeCriar ? (
                  <Link className={ui.linkDeAcao} href={`/agenda/novo?dia=${dia}`}>
                    + Novo<span className="somente-leitor-de-tela"> compromisso em {rotuloCurtoDoDia(dia)}</span>
                  </Link>
                ) : null}
              </div>
            ) : null}
            {doDia.length === 0 ? (
              <p className={estilos.semCompromisso}>Nenhum compromisso.</p>
            ) : (
              <ul className={estilos.compromissos}>
                {doDia.map((compromisso) => (
                  <ItemDaAgenda key={compromisso.id} compromisso={compromisso} pessoas={pessoas} nomes={nomes} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function ItemDaAgenda({
  compromisso,
  pessoas,
  nomes,
}: {
  compromisso: Compromisso;
  pessoas: readonly Opcao[];
  nomes: ReadonlyMap<string, string>;
}) {
  const cancelado = compromisso.estado === 'cancelado';
  return (
    <li className={estilos.compromisso}>
      <span className={estilos.horario}>{formatarHorario(compromisso)}</span>
      <div className={estilos.detalhes}>
        <div>
          <Link
            className={cancelado ? `${estilos.tituloDoCompromisso} ${estilos.cancelado}` : estilos.tituloDoCompromisso}
            href={`/agenda/${compromisso.id}`}
          >
            {compromisso.titulo}
          </Link>{' '}
          <ChipDoTipo tipo={compromisso.tipo} />
          {cancelado ? (
            <>
              {' '}
              <SeloCancelado />
            </>
          ) : null}
        </div>
        <div className={estilos.meta}>
          {compromisso.vinculo ? (
            <>
              Com <Link href={enderecoDoVinculo(compromisso.vinculo)}>{nomeDoVinculo(compromisso.vinculo, nomes)}</Link>
              {' · '}
            </>
          ) : null}
          {compromisso.local ? <>Local: {compromisso.local} · </> : null}
          Responsável: {nomeDoResponsavel(compromisso.responsavelId, pessoas)}
        </div>
      </div>
    </li>
  );
}

const DIAS_DA_SEMANA = [
  ['Dom', 'Domingo'],
  ['Seg', 'Segunda-feira'],
  ['Ter', 'Terça-feira'],
  ['Qua', 'Quarta-feira'],
  ['Qui', 'Quinta-feira'],
  ['Sex', 'Sexta-feira'],
  ['Sáb', 'Sábado'],
] as const;

/** Até quantas linhas cada dia mostra na grade; com mais compromissos, a última vira "+N mais". */
const LINHAS_POR_DIA = 3;

interface PropriedadesDoMes {
  /** Os dias da grade, de domingo a sábado (4 a 6 semanas). */
  dias: readonly string[];
  /** Um dia do mês mostrado: os dias dos meses vizinhos ficam esmaecidos. */
  referencia: string;
  rotulo: string;
  hoje: string;
  compromissos: ReadonlyMap<string, Compromisso[]>;
  enderecoDoDia: (dia: string) => string;
}

/** Mês: grade de domingo a sábado, com horário e título; o dia leva à visão do dia, com tudo. */
export function MesDaAgenda({ dias, referencia, rotulo, hoje, compromissos, enderecoDoDia }: PropriedadesDoMes) {
  const semanas: string[][] = [];
  for (let indice = 0; indice < dias.length; indice += 7) semanas.push(dias.slice(indice, indice + 7));
  const mes = referencia.slice(0, 7);

  return (
    <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
      <table className={estilos.mes}>
        <caption className="somente-leitor-de-tela">{rotulo}</caption>
        <thead>
          <tr>
            {DIAS_DA_SEMANA.map(([curto, extenso]) => (
              <th key={curto} scope="col">
                <span aria-hidden="true">{curto}</span>
                <span className="somente-leitor-de-tela">{extenso}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanas.map((semana) => (
            <tr key={semana[0]}>
              {semana.map((dia) => {
                const doDia = compromissos.get(dia) ?? [];
                const visiveis = doDia.length > LINHAS_POR_DIA ? doDia.slice(0, LINHAS_POR_DIA - 1) : doDia;
                const ocultos = doDia.length - visiveis.length;
                const quantos = `${doDia.length} ${doDia.length === 1 ? 'compromisso' : 'compromissos'}`;
                return (
                  <td key={dia} className={dia.startsWith(mes) ? undefined : estilos.foraDoMes}>
                    <Link
                      className={dia === hoje ? `${estilos.numero} ${estilos.numeroDeHoje}` : estilos.numero}
                      href={enderecoDoDia(dia)}
                      aria-current={dia === hoje ? 'date' : undefined}
                    >
                      <span aria-hidden="true">{Number(dia.slice(8))}</span>
                      <span className="somente-leitor-de-tela">
                        {rotuloCurtoDoDia(dia)}
                        {doDia.length > 0 ? `, ${quantos}` : ''}
                      </span>
                    </Link>
                    {doDia.length > 0 ? (
                      <span className={estilos.contagem} aria-hidden="true">
                        {doDia.length}
                      </span>
                    ) : null}
                    {visiveis.length > 0 ? (
                      <ul className={estilos.itensDoDia}>
                        {visiveis.map((compromisso) => (
                          <li key={compromisso.id}>
                            <Link
                              className={
                                compromisso.estado === 'cancelado'
                                  ? `${estilos.itemDoDia} ${estilos.cancelado}`
                                  : estilos.itemDoDia
                              }
                              href={`/agenda/${compromisso.id}`}
                              title={compromisso.titulo}
                            >
                              {compromisso.horaInicio ? `${compromisso.horaInicio} ` : ''}
                              {compromisso.titulo}
                              {compromisso.estado === 'cancelado' ? (
                                <span className="somente-leitor-de-tela"> (cancelado)</span>
                              ) : null}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {ocultos > 0 ? (
                      <Link className={estilos.mais} href={enderecoDoDia(dia)}>
                        +{ocultos} mais
                        <span className="somente-leitor-de-tela"> em {rotuloCurtoDoDia(dia)}</span>
                      </Link>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
