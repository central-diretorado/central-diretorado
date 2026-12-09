/**
 * Tabela de planos individuais (componente de servidor): consultora, trilha, progresso e prazo. Os nomes das
 * consultoras vêm da equipe, com a sessão de quem vê (ADR 0021); se a equipe cair, aparece o aviso no lugar do nome.
 */
import { formatarDia, hojeNoFuso, type PlanoIndividual } from '@central/contratos';
import Link from 'next/link';
import ui from '../../../componentes/ui.module.css';
import { nomeDoVinculo } from '../../../lib/referencias';
import { prazoVencido, textoDoProgresso } from '../../../lib/trilhas';

interface Propriedades {
  planos: readonly PlanoIndividual[];
  nomes: ReadonlyMap<string, string>;
  /** Na página de uma trilha, a coluna da trilha é repetida e sai. */
  mostrarTrilha?: boolean;
  vazio: React.ReactNode;
}

export function TabelaDePlanos({ planos, nomes, mostrarTrilha = true, vazio }: Propriedades) {
  const hoje = hojeNoFuso();
  const colunas = mostrarTrilha ? 5 : 4;
  return (
    <div className={`${ui.cartao} ${ui.envoltorioTabela}`}>
      <table className={ui.tabela}>
        <thead>
          <tr>
            <th scope="col">Consultora</th>
            {mostrarTrilha ? <th scope="col">Trilha</th> : null}
            <th scope="col">Progresso</th>
            <th scope="col" className={ui.colunaOpcional}>
              Prazo
            </th>
            <th scope="col">
              <span className="somente-leitor-de-tela">Ação</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {planos.length === 0 ? (
            <tr>
              <td className={ui.vazio} colSpan={colunas}>
                {vazio}
              </td>
            </tr>
          ) : (
            planos.map((plano) => (
              <tr key={plano.id}>
                <td className={ui.textoLivre}>
                  <Link href={`/consultoras/${plano.consultoraId}`}>
                    {nomeDoVinculo({ tipo: 'consultora', id: plano.consultoraId }, nomes)}
                  </Link>
                </td>
                {mostrarTrilha ? <td className={ui.textoLivre}>{plano.nomeDaTrilha}</td> : null}
                <td>{textoDoProgresso(plano)}</td>
                <td className={ui.colunaOpcional}>
                  {formatarDia(plano.prazo)}
                  {prazoVencido(plano, hoje) ? (
                    <>
                      {' '}
                      <span className={`${ui.chip} ${ui.chipAlerta}`}>Vencido</span>
                    </>
                  ) : null}
                </td>
                <td>
                  <Link className={ui.linkDeAcao} href={`/trilhas/planos/${plano.id}`}>
                    Abrir
                  </Link>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
