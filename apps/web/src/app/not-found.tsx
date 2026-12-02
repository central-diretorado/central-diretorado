import Link from 'next/link';
import ui from '../componentes/ui.module.css';
import { TelaDeAcesso } from '../componentes/TelaDeAcesso';

export default function NaoEncontrado() {
  return (
    <TelaDeAcesso>
      <h2>Página não encontrada</h2>
      <p>O endereço não existe ou você não tem acesso a ele.</p>
      <Link className={ui.botao} href="/">
        Voltar ao painel
      </Link>
    </TelaDeAcesso>
  );
}
