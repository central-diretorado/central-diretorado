/**
 * Próximos compromissos de uma consultora ou de um potencial, no perfil dela. É o critério de aceite da tela 08:
 * "abrir uma consultora mostra seus eventos". Componente de servidor: lê a API com a sessão de quem está vendo.
 * A agenda é de outro serviço (execução): se ele cair, só esta seção mostra o aviso e o perfil abre.
 */
import { formatarDia, hojeNoFuso, type Compromisso, type Pagina, type Vinculo } from '@central/contratos';
import Link from 'next/link';
import { formatarHorario } from '../lib/agenda';
import { buscarNaApiSeDisponivel } from '../lib/api-servidor';
import { chaveDoVinculo } from '../lib/referencias';
import type { SessaoDaCentral } from '../lib/sessao';
import { ChipDoTipo } from './Compromisso';
import ui from './ui.module.css';

export async function CompromissosVinculados({ sessao, vinculo }: { sessao: SessaoDaCentral; vinculo: Vinculo }) {
  if (!sessao.pode({ compromisso: ['ler'] })) return null;
  const consulta = new URLSearchParams({
    vinculoTipo: vinculo.tipo,
    vinculoId: vinculo.id,
    de: hojeNoFuso(),
    tamanhoPagina: '10',
  });
  const proximos = await buscarNaApiSeDisponivel<Pagina<Compromisso>>(`/api/agenda?${consulta.toString()}`);
  const chave = encodeURIComponent(chaveDoVinculo(vinculo));

  return (
    <section className={ui.cartao} aria-labelledby="titulo-agenda">
      <h2 className={ui.secaoTitulo} id="titulo-agenda">
        Agenda
      </h2>
      <div className={ui.envoltorioTabela}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <th scope="col">Dia</th>
              <th scope="col">Horário</th>
              <th scope="col">Compromisso</th>
              <th scope="col" className={ui.colunaOpcional}>
                Tipo
              </th>
              <th scope="col">
                <span className="somente-leitor-de-tela">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {proximos === null ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  Não foi possível carregar a agenda agora. Tente de novo em instantes.
                </td>
              </tr>
            ) : proximos.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  Nenhum compromisso marcado de hoje em diante.
                </td>
              </tr>
            ) : (
              proximos.itens.map((compromisso) => (
                <tr key={compromisso.id}>
                  <td>{formatarDia(compromisso.data)}</td>
                  <td>{formatarHorario(compromisso)}</td>
                  <td className={ui.textoLivre}>{compromisso.titulo}</td>
                  <td className={ui.colunaOpcional}>
                    <ChipDoTipo tipo={compromisso.tipo} />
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
      {proximos && proximos.total > proximos.itens.length ? (
        <p className={ui.ajuda}>
          Mostrando os próximos {proximos.itens.length} de {proximos.total}.
        </p>
      ) : null}
      <div className={ui.acoes}>
        {sessao.pode({ compromisso: ['criar'] }) ? (
          <Link className={ui.botaoSecundario} href={`/agenda/novo?vinculo=${chave}`}>
            + Novo compromisso
          </Link>
        ) : null}
        <Link href={`/agenda?vinculo=${chave}&estado=todos`}>Ver todos, inclusive os passados e os cancelados</Link>
      </div>
    </section>
  );
}
