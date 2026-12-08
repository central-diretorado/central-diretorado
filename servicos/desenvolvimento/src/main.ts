/**
 * Ponto de entrada do serviço de desenvolvimento. Valida o ambiente (falha cedo, com mensagem clara),
 * monta a aplicação e escuta. Guia: docs/guias/como-rodar.md.
 */
import { criarApp, lerAmbiente } from './app.js';

const ambiente = lerAmbiente();
const app = await criarApp(ambiente);
await app.listen({ port: ambiente.PORTA, host: ambiente.HOST });
