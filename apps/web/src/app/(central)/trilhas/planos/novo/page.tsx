import {
  TAMANHO_MAXIMO_DE_PAGINA,
  type Consultora,
  type Pagina,
  type PlanoIndividual,
  type Trilha,
} from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../../componentes/ui.module.css';
import { buscarNaApi, buscarNaApiSeDisponivel } from '../../../../../lib/api-servidor';
import { chaveDoVinculo, NOME_INDISPONIVEL, nomesDosVinculos } from '../../../../../lib/referencias';
import { exigirSessao } from '../../../../../lib/sessao';
import { FormularioPlano, type OpcaoDoPlano } from '../../FormularioPlano';

export const metadata: Metadata = { title: 'Novo plano individual' };

function texto(valor: string | string[] | undefined): string {
  return typeof valor === 'string' ? valor : '';
}

const porNome = (a: OpcaoDoPlano, b: OpcaoDoPlano) => a.nome.localeCompare(b.nome, 'pt-BR');

/**
 * Novo plano individual: escolhe a consultora e a trilha, e as etapas da trilha são COPIADAS para o plano. Vem
 * preenchido quando aberto do perfil da consultora (`?consultoraId=`) ou da trilha (`?trilhaId=`). As consultoras
 * vêm da equipe (ativas, até 100); quem já tem plano em andamento fica fora da lista.
 */
export default async function PaginaNovoPlano({ searchParams }: PageProps<'/trilhas/planos/novo'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ trilha: ['criar'] })) notFound();
  const busca = await searchParams;
  const consultoraInicial = texto(busca['consultoraId']);
  const trilhaInicial = texto(busca['trilhaId']);

  const [trilhas, emAndamento, ativas] = await Promise.all([
    buscarNaApi<Trilha[]>('/api/trilhas'),
    buscarNaApi<PlanoIndividual[]>('/api/trilhas/planos'),
    sessao.pode({ consultora: ['ler'] })
      ? buscarNaApiSeDisponivel<Pagina<Consultora>>(
          `/api/consultoras?situacao=ativas&tamanhoPagina=${TAMANHO_MAXIMO_DE_PAGINA}`,
        )
      : null,
  ]);
  const comPlano = new Set(emAndamento.map((plano) => plano.consultoraId));
  const consultoras: OpcaoDoPlano[] = (ativas?.itens ?? [])
    .filter((consultora) => !comPlano.has(consultora.id))
    .map(({ id, nome }) => ({ id, nome }));
  // A consultora pedida na URL entra mesmo fora das 100 primeiras, mas só se a equipe a devolver: o RLS da equipe
  // garante que ela é desta unidade.
  const pedida = /^[0-9a-f-]{36}$/i.test(consultoraInicial) ? consultoraInicial : '';
  if (pedida && !comPlano.has(pedida) && !consultoras.some((opcao) => opcao.id === pedida)) {
    const vinculo = { tipo: 'consultora', id: pedida } as const;
    const nome = (await nomesDosVinculos(sessao, [vinculo])).get(chaveDoVinculo(vinculo));
    if (nome !== undefined && nome !== NOME_INDISPONIVEL) consultoras.push({ id: pedida, nome });
  }
  consultoras.sort(porNome);
  const opcoesDeTrilha = trilhas.filter((trilha) => trilha.etapas.length > 0).map(({ id, nome }) => ({ id, nome }));
  const planoDaPedida = pedida ? emAndamento.find((plano) => plano.consultoraId === pedida) : undefined;

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Novo plano individual</h1>
          <p className={ui.subtitulo}>
            <Link href="/trilhas">Trilhas individuais</Link> / novo plano
          </p>
        </div>
      </div>
      {planoDaPedida ? (
        <div className={ui.alertaInfo} role="status">
          Esta consultora já tem um plano em andamento.{' '}
          <Link href={`/trilhas/planos/${planoDaPedida.id}`}>Abrir o plano</Link>. Para começar outro, arquive o atual.
        </div>
      ) : null}
      {ativas === null ? (
        <div className={ui.alertaErro} role="alert">
          Não foi possível carregar as consultoras agora. Tente de novo em instantes.
        </div>
      ) : null}
      {opcoesDeTrilha.length === 0 ? (
        <div className={ui.alertaInfo} role="status">
          Nenhuma trilha ativa com etapas. <Link href="/trilhas/nova">Cadastre uma trilha</Link> (ou desarquive uma) e
          inclua as etapas antes de criar um plano.
        </div>
      ) : (
        <div className={ui.cartao}>
          <FormularioPlano
            consultoras={consultoras}
            trilhas={opcoesDeTrilha}
            consultoraInicial={consultoras.some((opcao) => opcao.id === pedida) ? pedida : ''}
            trilhaInicial={opcoesDeTrilha.some((opcao) => opcao.id === trilhaInicial) ? trilhaInicial : ''}
          />
        </div>
      )}
      <p className={ui.ajuda}>
        As etapas da trilha são copiadas para o plano. Depois, dá para ajustar o plano da consultora sem mudar a trilha
        padrão.
      </p>
    </>
  );
}
