import { METAS_PROVISORIAS_DO_FUNIL, type ResumoConsultoras, type ResumoPotenciais } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusOficial } from '../../componentes/StatusOficial';
import ui from '../../componentes/ui.module.css';
import { buscarNaApi } from '../../lib/api-servidor';
import { exigirSessao } from '../../lib/sessao';

export const metadata: Metadata = { title: 'Painel' };

/** Tela 01 — Painel. Mostra só o que já existe de verdade: consultoras e o funil de potenciais. */
export default async function PaginaPainel() {
  const sessao = await exigirSessao();
  const podeVerEquipe = sessao.pode({ consultora: ['ler'] });
  const [resumo, funil] = await Promise.all([
    podeVerEquipe ? buscarNaApi<ResumoConsultoras>('/api/consultoras/resumo') : null,
    sessao.pode({ potencial: ['ler'] }) ? buscarNaApi<ResumoPotenciais>('/api/potenciais/resumo') : null,
  ]);
  const semStatus = resumo?.porStatus.find((linha) => linha.status === null)?.quantidade ?? 0;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Painel</h1>
          <p className={ui.subtitulo}>Resumo da unidade {sessao.unidade.nome}.</p>
        </div>
      </div>

      {funil ? (
        <div className={ui.grade}>
          <Link className={ui.cartao} href="/potenciais">
            <div className={ui.indicadorRotulo}>Inícios no mês</div>
            <div className={ui.indicadorValor}>
              {funil.iniciosNoMes} / {METAS_PROVISORIAS_DO_FUNIL.iniciosPorMes}
            </div>
            <div className={ui.indicadorLegenda}>Meta interna do mês</div>
          </Link>
          <Link className={ui.cartao} href="/potenciais">
            <div className={ui.indicadorRotulo}>Contatos hoje</div>
            <div className={ui.indicadorValor}>
              {funil.contatosHoje} / {METAS_PROVISORIAS_DO_FUNIL.contatosPorDia}
            </div>
            <div className={ui.indicadorLegenda}>Potenciais abordados (mínimo diário)</div>
          </Link>
          <Link className={ui.cartao} href="/potenciais?atrasados=true">
            <div className={ui.indicadorRotulo}>Retornos atrasados</div>
            <div className={ui.indicadorValor}>{funil.retornosAtrasados}</div>
            <div className={ui.indicadorLegenda}>Potenciais com contato vencido</div>
          </Link>
        </div>
      ) : null}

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
          Pontos do mês, ativas, tarefas vencidas e metas (Diretoria e Carro Rosa) entram no painel junto com os módulos
          de produção, tarefas e metas, a partir de dados reais e com a origem e a data de atualização de cada número.
        </p>
      </section>
    </>
  );
}
