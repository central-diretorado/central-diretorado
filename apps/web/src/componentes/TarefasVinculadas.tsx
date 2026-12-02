/**
 * Tarefas abertas ligadas a uma consultora ou a um potencial, no perfil dela (PDF: "perfil ligado a
 * treinamentos, tarefas, agenda e plano"). Componente de servidor: lê a API com a sessão de quem está vendo.
 * As tarefas são de outro serviço (execução): se ele cair, só esta seção mostra o aviso e o perfil abre.
 */
import type { Pagina, Tarefa, Vinculo } from '@central/contratos';
import Link from 'next/link';
import { buscarNaApiSeDisponivel } from '../lib/api-servidor';
import { formatarDia } from '../lib/datas';
import type { SessaoDaCentral } from '../lib/sessao';
import { chaveDoVinculo, nomeDoResponsavel, pessoasDaUnidade } from '../lib/tarefas';
import { ChipDoEstado, SeloVencida } from './Tarefa';
import ui from './ui.module.css';

export async function TarefasVinculadas({ sessao, vinculo }: { sessao: SessaoDaCentral; vinculo: Vinculo }) {
  if (!sessao.pode({ tarefa: ['ler'] })) return null;
  const consulta = new URLSearchParams({
    estado: 'abertas',
    vinculoTipo: vinculo.tipo,
    vinculoId: vinculo.id,
    tamanhoPagina: '20',
  });
  const [abertas, pessoas] = await Promise.all([
    buscarNaApiSeDisponivel<Pagina<Tarefa>>(`/api/tarefas?${consulta.toString()}`),
    pessoasDaUnidade(sessao),
  ]);
  const chave = encodeURIComponent(chaveDoVinculo(vinculo));

  return (
    <section className={ui.cartao} aria-labelledby="titulo-tarefas">
      <h2 className={ui.secaoTitulo} id="titulo-tarefas">
        Tarefas
      </h2>
      <div className={ui.envoltorioTabela}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <th scope="col">Tarefa</th>
              <th scope="col">Prazo</th>
              <th scope="col" className={ui.colunaOpcional}>
                Estado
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
            {abertas === null ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  Não foi possível carregar as tarefas agora. Tente de novo em instantes.
                </td>
              </tr>
            ) : abertas.itens.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  Nenhuma tarefa aberta.
                </td>
              </tr>
            ) : (
              abertas.itens.map((tarefa) => (
                <tr key={tarefa.id}>
                  <td className={ui.textoLivre}>
                    {tarefa.titulo}
                    {tarefa.vencida ? (
                      <>
                        {' '}
                        <SeloVencida />
                      </>
                    ) : null}
                  </td>
                  <td>{formatarDia(tarefa.prazo)}</td>
                  <td className={ui.colunaOpcional}>
                    <ChipDoEstado estado={tarefa.estado} />
                  </td>
                  <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>
                    {nomeDoResponsavel(tarefa.responsavelId, pessoas)}
                  </td>
                  <td>
                    <Link className={ui.linkDeAcao} href={`/tarefas/${tarefa.id}`}>
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className={ui.acoes}>
        {sessao.pode({ tarefa: ['criar'] }) ? (
          <Link className={ui.botaoSecundario} href={`/tarefas/nova?vinculo=${chave}`}>
            + Nova tarefa
          </Link>
        ) : null}
        <Link href={`/tarefas?estado=todas&vinculo=${chave}`}>Ver todas, inclusive as concluídas</Link>
      </div>
    </section>
  );
}
