import { ESTADOS_ABERTOS, type Tarefa } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChipDaPrioridade, ChipDoEstado, SeloVencida } from '../../../../componentes/Tarefa';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { formatarDia } from '../../../../lib/datas';
import { exigirSessao } from '../../../../lib/sessao';
import {
  enderecoDoVinculo,
  nomeDoResponsavel,
  nomeDoVinculo,
  nomesDosVinculos,
  opcoesDeVinculo,
  pessoasDaUnidade,
} from '../../../../lib/tarefas';
import { FormularioTarefa } from '../FormularioTarefa';
import { CancelarTarefa, ConcluirTarefa, ReabrirTarefa } from './AcoesDaTarefa';

export const metadata: Metadata = { title: 'Tarefa' };

const formatoDeMomento = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

/** Tela 07 — uma tarefa: dados, conclusão com resultado e data, cancelamento e reabertura. */
export default async function PaginaTarefa({ params }: PageProps<'/tarefas/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ tarefa: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para tarefa de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const tarefa = await buscarNaApiOuNulo<Tarefa>(`/api/tarefas/${id}`);
  if (!tarefa) notFound();

  const aberta = (ESTADOS_ABERTOS as readonly string[]).includes(tarefa.estado);
  const podeEditar = sessao.pode({ tarefa: ['editar'] });
  const [pessoas, nomes, vinculos] = await Promise.all([
    pessoasDaUnidade(sessao),
    tarefa.vinculo ? nomesDosVinculos(sessao, [tarefa.vinculo]) : null,
    aberta && podeEditar ? opcoesDeVinculo(sessao, tarefa.vinculo) : null,
  ]);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{tarefa.titulo}</h1>
          <p className={ui.subtitulo}>
            <Link href="/tarefas">Tarefas</Link> / <ChipDoEstado estado={tarefa.estado} />{' '}
            <ChipDaPrioridade prioridade={tarefa.prioridade} />
            {tarefa.vencida ? (
              <>
                {' '}
                <SeloVencida />
              </>
            ) : null}
          </p>
        </div>
        {aberta && podeEditar ? <CancelarTarefa tarefaId={tarefa.id} /> : null}
      </div>

      {tarefa.estado === 'concluida' ? (
        <div className={ui.alertaSucesso} role="status">
          Concluída em {formatarDia(tarefa.concluidaEm)}.{tarefa.resultado ? ` Resultado: ${tarefa.resultado}` : ''}
        </div>
      ) : null}
      {tarefa.estado === 'cancelada' ? (
        <div className={ui.alertaInfo} role="status">
          Tarefa cancelada: não conta nas pendentes. Reabra se precisar retomá-la.
        </div>
      ) : null}
      {!aberta && podeEditar ? (
        <section className={ui.cartao} aria-label="Reabrir">
          <p className={ui.texto}>
            Concluída ou cancelada, a tarefa fica somente leitura. Reabrir volta para &quot;pendente&quot; e limpa o
            resultado; o histórico guarda o que havia antes.
          </p>
          <ReabrirTarefa tarefaId={tarefa.id} />
        </section>
      ) : null}

      {aberta && podeEditar ? (
        <section className={ui.cartao} aria-labelledby="titulo-concluir">
          <h2 className={ui.secaoTitulo} id="titulo-concluir">
            Concluir
          </h2>
          <ConcluirTarefa tarefaId={tarefa.id} />
        </section>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {vinculos ? (
          <FormularioTarefa tarefa={tarefa} pessoas={pessoas} usuarioId={sessao.usuario.id} vinculos={vinculos} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Prazo</dt>
              <dd>{formatarDia(tarefa.prazo)}</dd>
            </div>
            <div>
              <dt>Responsável</dt>
              <dd>{nomeDoResponsavel(tarefa.responsavelId, pessoas)}</dd>
            </div>
            <div>
              <dt>Vínculo</dt>
              <dd>
                {tarefa.vinculo ? (
                  <Link href={enderecoDoVinculo(tarefa.vinculo)}>{nomeDoVinculo(tarefa.vinculo, nomes)}</Link>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt>Criada em</dt>
              <dd>{formatoDeMomento.format(new Date(tarefa.criadoEm))}</dd>
            </div>
            <div>
              <dt>Descrição</dt>
              <dd>{tarefa.descricao ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>
    </>
  );
}
