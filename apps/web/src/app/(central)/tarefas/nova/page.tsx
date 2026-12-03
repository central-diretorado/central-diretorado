import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { exigirSessao } from '../../../../lib/sessao';
import { chaveDoVinculo, lerChaveDoVinculo, opcoesDeVinculo, pessoasDaUnidade } from '../../../../lib/referencias';
import { FormularioTarefa } from '../FormularioTarefa';

export const metadata: Metadata = { title: 'Nova tarefa' };

/** Nova tarefa. Vindo do perfil de uma consultora ou de um potencial, o vínculo já chega escolhido (?vinculo=tipo:id). */
export default async function PaginaNovaTarefa({ searchParams }: PageProps<'/tarefas/nova'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ tarefa: ['criar'] })) notFound();

  const parametro = (await searchParams)['vinculo'];
  const vinculo = lerChaveDoVinculo(typeof parametro === 'string' ? parametro : undefined);
  const [pessoas, vinculos] = await Promise.all([pessoasDaUnidade(sessao), opcoesDeVinculo(sessao, vinculo)]);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Nova tarefa</h1>
          <p className={ui.subtitulo}>
            <Link href="/tarefas">Tarefas</Link> / nova
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioTarefa
          pessoas={pessoas}
          usuarioId={sessao.usuario.id}
          vinculos={vinculos}
          {...(vinculo ? { vinculoInicial: chaveDoVinculo(vinculo) } : {})}
        />
      </div>
    </>
  );
}
