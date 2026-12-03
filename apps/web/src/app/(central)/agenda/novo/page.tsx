import { hojeNoFuso } from '@central/contratos';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ui from '../../../../componentes/ui.module.css';
import { lerDia } from '../../../../lib/agenda';
import { chaveDoVinculo, lerChaveDoVinculo, opcoesDeVinculo, pessoasDaUnidade } from '../../../../lib/referencias';
import { exigirSessao } from '../../../../lib/sessao';
import { FormularioCompromisso } from '../FormularioCompromisso';

export const metadata: Metadata = { title: 'Novo compromisso' };

/**
 * Novo compromisso. Vindo de um dia da agenda, o dia já chega escolhido (?dia=AAAA-MM-DD); vindo do perfil de
 * uma consultora ou de um potencial, o vínculo também (?vinculo=tipo:id). Sem dia, sugere hoje.
 */
export default async function PaginaNovoCompromisso({ searchParams }: PageProps<'/agenda/novo'>) {
  const sessao = await exigirSessao();
  if (!sessao.pode({ compromisso: ['criar'] })) notFound();

  const parametros = await searchParams;
  const dia = lerDia(typeof parametros['dia'] === 'string' ? parametros['dia'] : '', hojeNoFuso());
  const vinculo = lerChaveDoVinculo(typeof parametros['vinculo'] === 'string' ? parametros['vinculo'] : undefined);
  const [pessoas, vinculos] = await Promise.all([pessoasDaUnidade(sessao), opcoesDeVinculo(sessao, vinculo)]);

  return (
    <>
      <div className={ui.cabecalhoDaPagina}>
        <div>
          <h1 className={ui.titulo}>Novo compromisso</h1>
          <p className={ui.subtitulo}>
            <Link href={`/agenda?dia=${dia}`}>Agenda</Link> / novo
          </p>
        </div>
      </div>
      <div className={ui.cartao}>
        <FormularioCompromisso
          pessoas={pessoas}
          usuarioId={sessao.usuario.id}
          vinculos={vinculos}
          diaInicial={dia}
          {...(vinculo ? { vinculoInicial: chaveDoVinculo(vinculo) } : {})}
        />
      </div>
    </>
  );
}
