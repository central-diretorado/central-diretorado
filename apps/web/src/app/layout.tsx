import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { avisoDoAmbiente } from '@/lib/ambiente';
import './globals.css';
import estilos from './layout.module.css';

export const metadata: Metadata = {
  title: { default: 'Central do Diretorado', template: '%s · Central do Diretorado' },
  description: 'Gestão, capacitação e acompanhamento da unidade.',
  // Área restrita: não deve aparecer em buscadores.
  robots: { index: false, follow: false },
  icons: { icon: '/icone.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#3b2433',
};

export default async function LayoutRaiz({ children }: { children: React.ReactNode }) {
  // Toda página é renderizada por requisição: é o que permite um nonce de CSP novo a cada resposta
  // (página pré-gerada no build não teria o nonce e os scripts seriam bloqueados pela CSP).
  await connection();
  // Lido por requisição (depois do connection()), não no build: a mesma imagem serve à produção e à demonstração.
  const aviso = avisoDoAmbiente(process.env.AMBIENTE);
  return (
    <html lang="pt-BR">
      <body>
        {aviso && (
          <div className={estilos.avisoDoAmbiente} role="note">
            {aviso}
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
