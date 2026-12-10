import { formatarTelefone, type Alteracao, type Consultora, type Pagina } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReativacaoDaConsultora } from '../../../../componentes/ReativacaoDaConsultora';
import { StatusOficial } from '../../../../componentes/StatusOficial';
import { CompromissosVinculados } from '../../../../componentes/CompromissosVinculados';
import { CursosDaConsultora } from '../../../../componentes/CursosDaConsultora';
import { TarefasVinculadas } from '../../../../componentes/TarefasVinculadas';
import { TrilhaDaConsultora } from '../../../../componentes/TrilhaDaConsultora';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiOuNulo } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioConsultora } from '../FormularioConsultora';
import { BotaoArquivar } from './BotaoArquivar';

export const metadata: Metadata = { title: 'Perfil da consultora' };

const ROTULOS_DOS_CAMPOS: Record<string, string> = {
  nome: 'nome',
  codigoMk: 'código MK',
  telefone: 'telefone',
  email: 'e-mail',
  dataInicio: 'data de início',
  iniciadoraId: 'iniciadora',
  statusOficial: 'status oficial',
  observacoes: 'observações',
  arquivadaEm: 'arquivamento',
};

const formatoDeData = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function descreverAlteracao(alteracao: Alteracao): string {
  if (alteracao.operacao === 'INSERT') return 'Cadastro criado';
  if (alteracao.operacao === 'DELETE') return 'Cadastro excluído';
  const campos = alteracao.camposAlterados.map((campo) => ROTULOS_DOS_CAMPOS[campo] ?? campo);
  return campos.length ? `Alterou ${campos.join(', ')}` : 'Alteração';
}

export default async function PaginaConsultora({ params }: PageProps<'/consultoras/[id]'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ consultora: ['ler'] })) notFound();
  const { id } = await params;
  // O ID vai para a API, que valida o formato e devolve 404 para consultora de outra unidade.
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const consultora = await buscarNaApiOuNulo<Consultora>(`/api/consultoras/${id}`);
  if (!consultora) notFound();

  const podeEditar = sessao.pode({ consultora: ['editar'] });
  const [historico, ativas] = await Promise.all([
    sessao.pode({ auditoria: ['ler'] }) ? buscarNaApi<Alteracao[]>(`/api/consultoras/${id}/historico`) : null,
    podeEditar ? buscarNaApi<Pagina<Consultora>>('/api/consultoras?situacao=ativas&tamanhoPagina=100') : null,
  ]);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>{consultora.nome}</h1>
          <p className={ui.subtitulo}>
            <Link href="/consultoras">Consultoras</Link> / perfil · <StatusOficial status={consultora.statusOficial} />
            {consultora.arquivadaEm ? (
              <>
                {' '}
                <span className={`${ui.chip} ${ui.chipNeutro}`}>Arquivada</span>
              </>
            ) : null}
          </p>
        </div>
        <span className={ui.acoes}>
          {sessao.pode({ titular: ['ler'] }) ? (
            <Link className={ui.linkDeAcao} href={`/titulares/exportacao?consultoraId=${consultora.id}`}>
              Exportar dados (LGPD)
            </Link>
          ) : null}
          {sessao.pode({ consultora: ['arquivar'] }) ? (
            <BotaoArquivar consultoraId={consultora.id} arquivada={Boolean(consultora.arquivadaEm)} />
          ) : null}
        </span>
      </div>

      <section className={ui.cartao} aria-labelledby="titulo-dados">
        <h2 className={ui.secaoTitulo} id="titulo-dados">
          Dados
        </h2>
        {podeEditar && ativas ? (
          <FormularioConsultora
            consultora={consultora}
            opcoesDeIniciadora={ativas.itens.map(({ id: idDaOpcao, nome }) => ({ id: idDaOpcao, nome }))}
          />
        ) : (
          <dl className={ui.definicoes}>
            <div>
              <dt>Código MK</dt>
              <dd>{consultora.codigoMk ?? '—'}</dd>
            </div>
            <div>
              <dt>Telefone</dt>
              <dd>{consultora.telefone ? formatarTelefone(consultora.telefone) : '—'}</dd>
            </div>
            <div>
              <dt>E-mail</dt>
              <dd>{consultora.email ?? '—'}</dd>
            </div>
            <div>
              <dt>Iniciadora</dt>
              <dd>{consultora.iniciadora?.nome ?? '—'}</dd>
            </div>
          </dl>
        )}
      </section>

      <TarefasVinculadas sessao={sessao} vinculo={{ tipo: 'consultora', id: consultora.id }} />
      <CompromissosVinculados sessao={sessao} vinculo={{ tipo: 'consultora', id: consultora.id }} />

      <ReativacaoDaConsultora
        sessao={sessao}
        consultora={{
          id: consultora.id,
          statusOficial: consultora.statusOficial,
          arquivada: Boolean(consultora.arquivadaEm),
        }}
      />

      <CursosDaConsultora sessao={sessao} consultoraId={consultora.id} arquivada={Boolean(consultora.arquivadaEm)} />
      <TrilhaDaConsultora sessao={sessao} consultoraId={consultora.id} arquivada={Boolean(consultora.arquivadaEm)} />

      <section className={ui.cartao} aria-labelledby="titulo-perfil">
        <h2 className={ui.secaoTitulo} id="titulo-perfil">
          Perfil vinculado
        </h2>
        <p className={ui.texto}>
          A produção desta consultora (clientes e vendas) aparecerá aqui, ligada a este mesmo cadastro, quando o módulo
          for entregue.
        </p>
      </section>

      {historico ? (
        <section className={ui.cartao} aria-labelledby="titulo-historico">
          <h2 className={ui.secaoTitulo} id="titulo-historico">
            Histórico de alterações
          </h2>
          <div className={ui.envoltorioTabela}>
            <table className={ui.tabela}>
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Quem</th>
                  <th scope="col">O quê</th>
                </tr>
              </thead>
              <tbody>
                {historico.map((alteracao) => (
                  <tr key={alteracao.id}>
                    <td>{formatoDeData.format(new Date(alteracao.ocorridoEm))}</td>
                    <td className={ui.textoLivre}>{alteracao.usuario?.nome ?? 'Sistema'}</td>
                    <td className={ui.textoLivre}>{descreverAlteracao(alteracao)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
