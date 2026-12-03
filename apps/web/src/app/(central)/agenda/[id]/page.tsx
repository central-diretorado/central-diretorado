import { ROTULOS_DOS_TIPOS_DE_COMPROMISSO, type Compromisso } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChipDoTipo, SeloCancelado } from '../../../../componentes/Compromisso';
import ui from '../../../../componentes/ui.module.css';
import { formatarHorario, rotuloDoPeriodo } from '../../../../lib/agenda';
import { buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import {
  enderecoDoVinculo,
  nomeDoResponsavel,
  nomeDoVinculo,
  nomesDosVinculos,
  opcoesDeVinculo,
  pessoasDaUnidade,
} from '../../../../lib/referencias';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioCompromisso } from '../FormularioCompromisso';
import { CancelarCompromisso, ReativarCompromisso } from './AcoesDoCompromisso';

export const metadata: Metadata = { title: 'Compromisso' };

const formatoDeMomento = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

/** Tela 08 — um compromisso: dados (editáveis enquanto agendado), cancelamento e reativação. */
export default async function PaginaCompromisso({ params }: PageProps<'/agenda/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ compromisso: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para compromisso de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const compromisso = await buscarNaApiOuNulo<Compromisso>(`/api/agenda/${id}`);
  if (!compromisso) notFound();

  const agendado = compromisso.estado === 'agendado';
  const podeEditar = sessao.pode({ compromisso: ['editar'] });
  const [pessoas, nomes, vinculos] = await Promise.all([
    pessoasDaUnidade(sessao),
    compromisso.vinculo ? nomesDosVinculos(sessao, [compromisso.vinculo]) : null,
    agendado && podeEditar ? opcoesDeVinculo(sessao, compromisso.vinculo) : null,
  ]);
  const quando = `${rotuloDoPeriodo('dia', compromisso.data)} · ${formatarHorario(compromisso)}`;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{compromisso.titulo}</h1>
          <p className={ui.subtitulo}>
            <Link href={`/agenda?visao=dia&dia=${compromisso.data}`}>Agenda</Link> / {quando}{' '}
            <ChipDoTipo tipo={compromisso.tipo} />
            {agendado ? null : (
              <>
                {' '}
                <SeloCancelado />
              </>
            )}
          </p>
        </div>
        {agendado && podeEditar ? <CancelarCompromisso compromissoId={compromisso.id} /> : null}
      </div>

      {agendado ? null : (
        <div className={ui.alertaInfo} role="status">
          Compromisso cancelado: saiu da agenda e só aparece no filtro &quot;Cancelados&quot;. Nada foi apagado.
        </div>
      )}
      {!agendado && podeEditar ? (
        <section className={ui.cartao} aria-label="Reativar">
          <p className={ui.texto}>
            Cancelado, o compromisso fica somente leitura. Reativar volta para &quot;agendado&quot; com os mesmos dados;
            o histórico de alterações guarda cada passo.
          </p>
          <ReativarCompromisso compromissoId={compromisso.id} />
        </section>
      ) : null}

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {vinculos ? (
          <FormularioCompromisso
            compromisso={compromisso}
            pessoas={pessoas}
            usuarioId={sessao.usuario.id}
            vinculos={vinculos}
          />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Quando</dt>
              <dd>{quando}</dd>
            </div>
            <div>
              <dt>Tipo</dt>
              <dd>{ROTULOS_DOS_TIPOS_DE_COMPROMISSO[compromisso.tipo]}</dd>
            </div>
            <div>
              <dt>Local</dt>
              <dd>{compromisso.local ?? '—'}</dd>
            </div>
            <div>
              <dt>Responsável</dt>
              <dd>{nomeDoResponsavel(compromisso.responsavelId, pessoas)}</dd>
            </div>
            <div>
              <dt>Vínculo</dt>
              <dd>
                {compromisso.vinculo ? (
                  <Link href={enderecoDoVinculo(compromisso.vinculo)}>{nomeDoVinculo(compromisso.vinculo, nomes)}</Link>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt>Criado em</dt>
              <dd>{formatoDeMomento.format(new Date(compromisso.criadoEm))}</dd>
            </div>
            <div>
              <dt>Descrição</dt>
              <dd>{compromisso.descricao ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>
    </>
  );
}
