import type { Metadata } from 'next';
import { TelaDeAcesso } from '../../../componentes/TelaDeAcesso';
import { AceitarConvite } from './AceitarConvite';

export const metadata: Metadata = { title: 'Convite' };

export default async function PaginaConvite({ params }: PageProps<'/convite/[id]'>) {
  const { id } = await params;
  return (
    <TelaDeAcesso>
      <h2>Você recebeu um convite</h2>
      <p>Crie sua senha para entrar na unidade. Se você já tem conta, entre com ela.</p>
      <AceitarConvite conviteId={id} />
    </TelaDeAcesso>
  );
}
