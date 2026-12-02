import type { ResumoConsultoras } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusOficial } from '../../componentes/StatusOficial';
import ui from '../../componentes/ui.module.css';
import { buscarNaApi } from '../../lib/api-servidor';
import { exigirSessao } from '../../lib/sessao';

export const metadata: Metadata = { title: 'Painel' };

/** Tela 01 — Painel. Por enquanto mostra o que já existe de verdade (consultoras). */
export default async function PaginaPainel() {
  const sessao = await exigirSessao();
  const podeVerEquipe = sessao.pode({ consultora: ['ler'] });
  const resumo = podeVerEquipe ? await buscarNaApi<ResumoConsultoras>('/api/consultoras/resumo') : null;
  const semStatus = resumo?.porStatus.find((linha) => linha.status === null)?.quantidade ?? 0;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Painel</h1>
          <p className={ui.subtitulo}>Resumo da unidade {sessao.unidade.nome}.</p>
        </div>
      </div>

      {resumo ? (
        <>
          <div className={ui.grade}>
            <div className={ui.cartao}>
              <div className={ui.indicadorRotulo}>Consultoras cadastradas</div>
              <div className={ui.indicadorValor}>{resumo.total}</div>
              <div className={ui.indicadorLegenda}>Sem contar arquivadas</div>
            </div>
            <div className={ui.cartao}>
              <div className={ui.indicadorRotulo}>Status a confirmar</div>
              <div className={ui.indicadorValor}>{semStatus}</div>
              <div className={ui.indicadorLegenda}>Sem status oficial registrado</div>
            </div>
            <div className={ui.cartao}>
              <div className={ui.indicadorRotulo}>Arquivadas</div>
              <div className={ui.indicadorValor}>{resumo.arquivadas}</div>
              <div className={ui.indicadorLegenda}>Histórico preservado</div>
            </div>
          </div>

          <section className={ui.cartao} aria-labelledby="titulo-status">
            <h2 className={ui.secaoTitulo} id="titulo-status">
              Consultoras por status oficial
            </h2>
            <div className={ui.envoltorioTabela}>
              <table className={ui.tabela}>
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Quantidade</th>
                  </tr>
                </thead>
                <tbody>
                  {resumo.porStatus.length === 0 ? (
                    <tr>
                      <td className={ui.vazio} colSpan={2}>
                        Nenhuma consultora cadastrada ainda. <Link href="/consultoras/nova">Cadastrar a primeira</Link>
                      </td>
                    </tr>
                  ) : (
                    resumo.porStatus.map((linha) => (
                      <tr key={linha.status ?? 'sem-status'}>
                        <td>
                          <StatusOficial status={linha.status} />
                        </td>
                        <td>{linha.quantidade}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <div className={ui.alertaInfo}>
          Boas-vindas! Seu acesso individual (trilha, cursos e agenda) chega com os próximos módulos.
        </div>
      )}

      <section className={ui.cartao} aria-labelledby="titulo-proximos">
        <h2 className={ui.secaoTitulo} id="titulo-proximos">
          Próximos indicadores
        </h2>
        <p className={ui.texto}>
          Pontos do mês, inícios, ativas, tarefas vencidas e metas (Diretoria e Carro Rosa) entram no painel junto com
          os módulos de produção, potenciais, tarefas e metas, a partir de dados reais e com a origem e a data de
          atualização de cada número.
        </p>
      </section>
    </>
  );
}
