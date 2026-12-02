/**
 * Configuração do app. Tudo aqui é PÚBLICO (vai dentro do app instalado e pode ser extraído):
 * o app não guarda nenhum segredo. Quem protege os dados é a API (sessão + permissões + RLS).
 */
const url = process.env.EXPO_PUBLIC_API_URL;

if (!url) {
  throw new Error('Defina EXPO_PUBLIC_API_URL (veja apps/mobile/.env.exemplo).');
}
// Fora do modo de desenvolvimento, só HTTPS: sem isso, a sessão trafegaria em texto puro.
if (!__DEV__ && !url.startsWith('https://')) {
  throw new Error('Em produção, EXPO_PUBLIC_API_URL precisa usar https://');
}

export const API_URL = url.replace(/\/+$/, '');
export const ESQUEMA_DO_APP = 'centraldiretorado';
