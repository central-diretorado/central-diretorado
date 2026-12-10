import {
  DECLARACAO_DO_COMPARTILHAMENTO,
  DECLARACAO_DO_HISTORICO,
  DECLARACAO_DOS_ASSUNTOS,
  RETIDOS_POR_OBRIGACAO_LEGAL,
  type ExportacaoDoServico,
} from '@central/contratos';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../../lib/api-servidor';
import { exigirSessao } from '../../../../lib/sessao';
import {
  arquivoDaExportacao,
  camposDaDeclaracao,
  comPotencialDeOrigem,
  consultaDaPessoa,
  mudancasDaAlteracao,
  nomeDaTitular,
  nomeDoArquivo,
  pessoaDosParametros,
  rotuloDaOperacao,
  rotuloDoAutor,
  rotuloDoCampo,
  secoesEmOrdem,
  valorLegivel,
} from '../../../../lib/titulares';
import { AcoesDaExportacao } from './AcoesDaExportacao';
import estilos from './exportacao.module.css';

export const metadata: Metadata = { title: 'Dados da titular' };

/**
 * Exportação dos dados de uma titular (ADR 0032): a declaração completa (LGPD, art. 19, II), para imprimir ou salvar
 * em PDF, e o arquivo JSON (portabilidade). Só a diretora. Os três serviços são o assunto da página: se um falhar, a
 * página não abre, porque uma declaração incompleta seria pior que nenhuma.
 */
export default async function PaginaExportacao({ searchParams }: PageProps<'/titulares/exportacao'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ titular: ['ler'] })) notFound();
  const pessoaPedida = pessoaDosParametros(await searchParams);
  if (!pessoaPedida) notFound();

  // A equipe primeiro: ela acha o potencial de origem da consultora, que a execução também precisa receber.
  const equipe = await buscarNaApi<ExportacaoDoServico>(
    `/api/titulares/equipe/dados?${consultaDaPessoa(pessoaPedida)}`,
  );
  const pessoa = comPotencialDeOrigem(pessoaPedida, equipe);
  const consulta = consultaDaPessoa(pessoa);
  const [execucao, desenvolvimento] = await Promise.all([
    buscarNaApi<ExportacaoDoServico>(`/api/titulares/execucao/dados?${consulta}`),
    buscarNaApi<ExportacaoDoServico>(`/api/titulares/desenvolvimento/dados?${consulta}`),
  ]);
  const exportacoes = [equipe, execucao, desenvolvimento];
  const geradoEm = new Date().toISOString();
  const nome = nomeDaTitular(exportacoes);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Dados de {nome ?? 'pessoa sem cadastro nesta unidade'}</h1>
          <p className={ui.subtitulo}>
            {sessao.unidade.nome} · declaração completa (LGPD, art. 19) gerada em {valorLegivel(geradoEm)}
          </p>
        </div>
        <AcoesDaExportacao
          conteudo={arquivoDaExportacao(pessoa, exportacoes, geradoEm)}
          nomeDoArquivo={nomeDoArquivo(geradoEm)}
        />
      </div>

      <div className={`${ui.alertaInfo} ${estilos.naoImprimir}`} role="note">
        <p className={ui.texto}>
          <strong>Revise antes de enviar.</strong> Observações, descrições e outros textos livres podem citar outras
          pessoas: tire o que não for da titular. Envie só para o contato que já está no cadastro. O sistema não guarda
          cópia desta declaração nem do arquivo.
        </p>
        <p className={ui.texto}>
          Ainda não entram aqui a conta de acesso e o registro de acesso (para quem tem login) nem as vendas. Se a
          pessoa tiver login ou compras, peça esses dados à empresa que opera o sistema antes de responder.
        </p>
      </div>

      {nome ? null : (
        <div className={ui.alertaInfo} role="status">
          Nenhum cadastro encontrado com esses IDs nesta unidade.
        </div>
      )}

      <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-sobre">
        <h2 className={ui.secaoTitulo} id="titulo-sobre">
          Quem vê e com quem os dados são compartilhados
        </h2>
        <p className={ui.texto}>{DECLARACAO_DO_COMPARTILHAMENTO}</p>
        <p className={ui.texto}>{DECLARACAO_DO_HISTORICO}</p>
      </section>

      {secoesEmOrdem(exportacoes).map(({ assunto, registros }) => {
        const declaracao = DECLARACAO_DOS_ASSUNTOS[assunto];
        return (
          <section key={assunto} className={`${ui.cartao} ${ui.pilha}`} aria-labelledby={`assunto-${assunto}`}>
            <h2 className={ui.secaoTitulo} id={`assunto-${assunto}`}>
              {declaracao.titulo}
            </h2>
            <dl className={ui.definicoes}>
              <div>
                <dt>Dados</dt>
                <dd>{declaracao.dados}</dd>
              </div>
              <div>
                <dt>Origem</dt>
                <dd>{declaracao.origem}</dd>
              </div>
              <div>
                <dt>Finalidade</dt>
                <dd>{declaracao.finalidade}</dd>
              </div>
              <div>
                <dt>Base legal</dt>
                <dd>{declaracao.baseLegal}</dd>
              </div>
              <div>
                <dt>Prazo</dt>
                <dd>{declaracao.prazo}</dd>
              </div>
            </dl>
            {registros.length === 0 ? (
              <p className={ui.vazio}>Nenhum registro.</p>
            ) : (
              registros.map((registro, indice) => (
                <article key={registro.id} className={estilos.registro}>
                  <h3 className={ui.rotulo}>
                    Registro {indice + 1} de {registros.length}
                  </h3>
                  <dl className={ui.definicoes}>
                    {camposDaDeclaracao(registro.dados).map(([campo, valor]) => (
                      <div key={campo}>
                        <dt>{rotuloDoCampo(campo)}</dt>
                        <dd className={ui.textoLivre}>{valorLegivel(valor)}</dd>
                      </div>
                    ))}
                  </dl>
                  {registro.historico.length > 0 ? (
                    <div className={ui.envoltorioTabela}>
                      <table className={ui.tabela}>
                        <caption className={ui.rotulo}>Histórico de alterações</caption>
                        <thead>
                          <tr>
                            <th scope="col">Quando</th>
                            <th scope="col">Papel de quem alterou</th>
                            <th scope="col">O quê</th>
                            <th scope="col">O que mudou</th>
                          </tr>
                        </thead>
                        <tbody>
                          {registro.historico.map((alteracao, posicao) => (
                            <tr key={`${alteracao.ocorridoEm}-${posicao}`}>
                              <td>{valorLegivel(alteracao.ocorridoEm)}</td>
                              <td>{rotuloDoAutor(alteracao.autorPapel)}</td>
                              <td>{rotuloDaOperacao(alteracao.operacao)}</td>
                              <td className={ui.textoLivre}>
                                {mudancasDaAlteracao(alteracao).map((mudanca) => (
                                  <span key={mudanca.campo} className={estilos.mudanca}>
                                    {mudanca.campo}: {mudanca.antes} → {mudanca.depois}
                                  </span>
                                ))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </article>
              ))
            )}
          </section>
        );
      })}

      <section className={`${ui.cartao} ${ui.pilha}`} aria-labelledby="titulo-obrigacao">
        <h2 className={ui.secaoTitulo} id="titulo-obrigacao">
          O que fica por obrigação legal
        </h2>
        <p className={ui.texto}>
          Mesmo depois de um pedido de eliminação, estes registros ficam guardados pelo prazo da lei. Quando um cadastro
          é apagado, ficam só números sem identificação, como quantas vendas a unidade teve num mês.
        </p>
        <div className={ui.envoltorioTabela}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Registro</th>
                <th scope="col">Prazo</th>
                <th scope="col">Por quê</th>
              </tr>
            </thead>
            <tbody>
              {RETIDOS_POR_OBRIGACAO_LEGAL.map((retido) => (
                <tr key={retido.dado}>
                  <td>{retido.dado}</td>
                  <td>{retido.prazo}</td>
                  <td>{retido.motivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
