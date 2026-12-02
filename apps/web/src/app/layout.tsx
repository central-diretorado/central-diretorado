import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import './globals.css';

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
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
