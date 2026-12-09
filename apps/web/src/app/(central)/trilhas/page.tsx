import type { PlanoIndividual, Trilha } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../componentes/ui.module.css';
import { buscarNaApi } from '../../../lib/api-servidor';
import { nomesDosVinculos } from '../../../lib/referencias';
import { exigirSessao } from '../../../lib/sessao';
import { TabelaDePlanos } from './TabelaDePlanos';

export const metadata: Metadata = { title: 'Trilhas individuais' };

/**
 * Tela 10 — Trilhas individuais: os planos em andamento das consultoras e as trilhas padrão da unidade. O plano
 * COPIA as etapas da trilha quando nasce, então ajustar o plano de uma consultora não muda a trilha (ADR 0028).
 */
export default async function PaginaTrilhas() {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['ler'] })) notFound();

  const [trilhas, planos] = await Promise.all([
    buscarNaApi<Trilha[]>('/api/trilhas?situacao=todos'),
    buscarNaApi<PlanoIndividual[]>('/api/trilhas/planos'),
  ]);
  const nomes = await nomesDosVinculos(
    sessao,
    planos.map((plano) => ({ tipo: 'consultora' as const, id: plano.consultoraId })),
  );
  const ativas = trilhas.filter((trilha) => trilha.arquivadoEm === null);
  const arquivadas = trilhas.filter((trilha) => trilha.arquivadoEm !== null);
  const podeCriar = sessao.pode({ trilha: ['criar'] });

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Trilhas individuais</h1>
          <p className={ui.subtitulo}>Plano de cada consultora, com o que ela assistiu e executou em cada etapa.</p>
        </div>
        {podeCriar && ativas.length > 0 ? (
          <Link className={ui.botao} href="/trilhas/planos/novo">
            + Novo plano
          </Link>
        ) : null}
      </div>

      <section aria-labelledby="titulo-planos">
        <h2 className={ui.secaoTitulo} id="titulo-planos">
          Planos em andamento ({planos.length})
        </h2>
        <TabelaDePlanos
          planos={planos}
          nomes={nomes}
          vazio={
            ativas.length === 0
              ? 'Nenhum plano ainda. Comece cadastrando uma trilha com as etapas.'
              : 'Nenhum plano em andamento. Crie um plano para uma consultora a partir de uma trilha.'
          }
        />
      </section>

      <section aria-labelledby="titulo-trilhas">
        <div className={ui.cabecalhoDaPagina}>
          <h2 className={ui.secaoTitulo} id="titulo-trilhas">
            Trilhas padrão
          </h2>
          {podeCriar ? (
            <Link className={ui.botao} href="/trilhas/nova">
              + Nova trilha
            </Link>
          ) : null}
        </div>
        <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
          <table className={ui.tabela}>
            <thead>
              <tr>
                <th scope="col">Trilha</th>
                <th scope="col">Etapas</th>
                <th scope="col" className={ui.colunaOpcional}>
                  Planos em andamento
                </th>
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ativas.length === 0 ? (
                <tr>
                  <td className={ui.vazio} colSpan={4}>
                    Nenhuma trilha cadastrada. Cadastre a trilha da unidade (ex.: os primeiros 30 dias) com o tema, a
                    tarefa e o link de cada dia.
                  </td>
                </tr>
              ) : (
                ativas.map((trilha) => (
                  <tr key={trilha.id}>
                    <td className={ui.textoLivre}>{trilha.nome}</td>
                    <td>{trilha.etapas.length}</td>
                    <td className={ui.colunaOpcional}>{trilha.planosEmAndamento}</td>
                    <td>
                      <Link className={ui.linkDeAcao} href={`/trilhas/${trilha.id}`}>
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {arquivadas.length > 0 ? (
          <details>
            <summary>Arquivadas ({arquivadas.length})</summary>
            <ul>
              {arquivadas.map((trilha) => (
                <li key={trilha.id}>
                  <Link href={`/trilhas/${trilha.id}`}>{trilha.nome}</Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </>
  );
}
