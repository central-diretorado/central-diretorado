import {
  formatarDia,
  formatarTelefone,
  ROTULOS_DAS_ETAPAS,
  ROTULOS_DOS_CANAIS,
  ROTULOS_DOS_INTERESSES,
  type Consultora,
  type Interacao,
  type Pagina,
  type Potencial,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EtapaDoPotencial, SeloAtrasado } from '../../../../componentes/EtapaDoPotencial';
import { CompromissosVinculados } from '../../../../componentes/CompromissosVinculados';
import { TarefasVinculadas } from '../../../../componentes/TarefasVinculadas';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioPotencial } from '../FormularioPotencial';
import { ConfirmarInicio } from './ConfirmarInicio';
import { FormularioContato } from './FormularioContato';

export const metadata: Metadata = { title: 'Potencial' };

const formatoDeMomento = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function descreverContato(interacao: Interacao): string {
  const partes = [interacao.resposta];
  if (interacao.etapaNova) partes.push(`Etapa: ${ROTULOS_DAS_ETAPAS[interacao.etapaNova]}`);
  if (interacao.proximaAcao) partes.push(`Próxima ação: ${interacao.proximaAcao}`);
  if (interacao.proximoContatoEm) partes.push(`Retorno: ${formatarDia(interacao.proximoContatoEm)}`);
  return partes.filter(Boolean).join(' · ') || '—';
}

export default async function PaginaPotencial({ params }: PageProps<'/potenciais/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ potencial: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para potencial de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const potencial = await buscarNaApiOuNulo<Potencial>(`/api/potenciais/${id}`);
  if (!potencial) notFound();

  const convertido = potencial.etapa === 'inicio';
  const podeEditar = !convertido && sessao.pode({ potencial: ['editar'] });
  const podeConverter = !convertido && sessao.pode({ potencial: ['converter'], consultora: ['criar'] });
  const [interacoes, ativas] = await Promise.all([
    buscarNaApi<Interacao[]>(`/api/potenciais/${id}/interacoes`),
    (podeEditar || podeConverter) && sessao.pode({ consultora: ['ler'] })
      ? buscarNaApi<Pagina<Consultora>>('/api/consultoras?situacao=ativas&tamanhoPagina=100')
      : null,
  ]);
  const opcoes = (ativas?.itens ?? []).map(({ id: idDaOpcao, nome }) => ({ id: idDaOpcao, nome }));

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{potencial.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/potenciais">Potenciais</Link> / <EtapaDoPotencial etapa={potencial.etapa} />
            {potencial.retornoAtrasado ? (
              <>
                {' '}
                <SeloAtrasado />
              </>
            ) : null}
          </p>
        </div>
        {sessao.pode({ titular: ['ler'] }) ? (
          <Link className={ui.linkDeAcao} href={`/titulares/exportacao?potencialId=${potencial.id}`}>
            Exportar dados (LGPD)
          </Link>
        ) : null}
      </div>

      {convertido && potencial.consultora ? (
        <div className={ui.alertaSucesso} role="status">
          Início confirmado em{' '}
          {potencial.convertidoEm ? formatoDeMomento.format(new Date(potencial.convertidoEm)) : '—'}.{' '}
          <Link href={`/consultoras/${potencial.consultora.id}`}>Abrir o cadastro de {potencial.consultora.nome}</Link>
        </div>
      ) : null}

      {podeEditar ? (
        <section className={ui.cartao} aria-labelledby="titulo-contato">
          <h2 className={ui.secaoTitulo} id="titulo-contato">
            Registrar contato
          </h2>
          <FormularioContato potencialId={potencial.id} etapaAtual={potencial.etapa} />
        </section>
      ) : null}

      <TarefasVinculadas sessao={sessao} vinculo={{ tipo: 'potencial', id: potencial.id }} />
      <CompromissosVinculados sessao={sessao} vinculo={{ tipo: 'potencial', id: potencial.id }} />

      <section className={ui.cartao} aria-labelledby="titulo-historico">
        <h2 className={ui.secaoTitulo} id="titulo-historico">
          Histórico de contatos
        </h2>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                <th scope="col">Canal</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Interesse
                </th>
                <th scope="col">O que aconteceu</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Quem registrou
                </th>
              </tr>
            </thead>
            <tbody>
              {interacoes.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={5}>
                    Nenhum contato registrado ainda.
                  </td>
                </tr>
              ) : (
                interacoes.map((interacao) => (
                  <tr key={interacao.id}>
                    <td>{formatarDia(interacao.ocorridoEm)}</td>
                    <td>{ROTULOS_DOS_CANAIS[interacao.canal]}</td>
                    <td className={ui.colunaOpcional}>
                      {interacao.interesse ? ROTULOS_DOS_INTERESSES[interacao.interesse] : '—'}
                    </td>
                    <td className={ui.textoLivre}>{descreverContato(interacao)}</td>
                    <td className={`${ui.colunaOpcional} ${ui.textoLivre}`}>{interacao.registradaPor?.nome ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {podeEditar ? (
          <FormularioPotencial potencial={potencial} opcoesDeIniciadora={opcoes} />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Telefone</dt>
              <dd>{potencial.telefone ? formatarTelefone(potencial.telefone) : '—'}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{potencial.email ?? '—'}</dd>
            </div>
            <div>
              <dt>Quem trouxe</dt>
              <dd>{potencial.iniciadora?.nome ?? '—'}</dd>
            </div>
            <div>
              <dt>Último contato</dt>
              <dd>{formatarDia(potencial.ultimoContatoEm)}</dd>
            </div>
          </dl>
        )}
      </section>

      {podeConverter ? (
        <section className={ui.cartao} aria-labelledby="titulo-inicio">
          <h2 className={ui.secaoTitulo} id="titulo-inicio">
            Confirmar início
          </h2>
          <p className={ui.texto}>
            Quando o início for confirmado, o potencial vira consultora (sem repetir o cadastro) e entra nas metas do
            mês.
          </p>
          <ConfirmarInicio
            potencialId={potencial.id}
            iniciadoraId={potencial.iniciadora?.id ?? null}
            consultoras={opcoes}
          />
        </section>
      ) : null}
    </>
  );
}
