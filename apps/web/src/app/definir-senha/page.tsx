import type { Metadata } from 'next';
import { TelaDeAcesso } from '../../componentes/TelaDeAcesso';
import { FormularioDefinirSenha } from './FormularioDefinirSenha';

export const metadata: Metadata = { title: 'Definir senha' };

export default async function PaginaDefinirSenha({ searchParams }: PageProps<'/definir-senha'>) {
  const { token } = await searchParams;
  return (
    <TelaDeAcesso>
      <h2>Defina sua senha</h2>
      <p>Escolha uma senha com pelo menos 12 caracteres. Uma frase que só você conhece é uma boa ideia.</p>
      <FormularioDefinirSenha token={typeof token === 'string' ? token : ''} />
    </TelaDeAcesso>
  );
}
