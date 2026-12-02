import type { Metadata } from 'next';
import { TelaDeAcesso } from '../../componentes/TelaDeAcesso';
import { FormularioEntrar } from './FormularioEntrar';

export const metadata: Metadata = { title: 'Entrar' };

export default function PaginaEntrar() {
  return (
    <TelaDeAcesso>
      <h2>Entrar</h2>
      <p>Use o e-mail e a senha da sua conta.</p>
      <FormularioEntrar />
    </TelaDeAcesso>
  );
}
