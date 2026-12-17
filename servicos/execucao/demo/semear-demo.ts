/**
 * Seed da DEMONSTRAÇÃO na execução (docs/guias/demonstracao.md): produtos, clientes, vendas e tarefas INVENTADOS.
 * Só existe na imagem do alvo "demo" (servicos/Dockerfile); a de produção não leva este código.
 *
 *   node dist-demo/demo/semear-demo.js   (no container, com AMBIENTE=demo e DEMO_UNIDADE_ID/USUARIO_ID/USUARIO_NOME)
 *
 * Usa os próprios serviços de domínio (validação, RLS e histórico). Idempotente: produtos, clientes e tarefas são
 * procurados pelo nome; as vendas só são criadas se a unidade ainda não tiver nenhuma (venda não tem nome).
 * Nomes claramente inventados, e-mails no domínio reservado example.com e telefones (11) 90000-0xxx.
 */
import { NestFactory } from '@nestjs/core';
import {
  concluirTarefaSchema,
  criarClienteSchema,
  criarProdutoSchema,
  criarTarefaSchema,
  criarVendaSchema,
  listarClientesQuerySchema,
  listarProdutosQuerySchema,
  listarTarefasQuerySchema,
  listarVendasQuerySchema,
  registrarRecebimentoSchema,
  z,
  type CriarCliente,
  type CriarTarefa,
} from '@central/contratos';
import type { ContextoDaUnidade } from '@central/nucleo/banco';
import { lerAmbiente } from '../src/ambiente.js';
import { AppModule } from '../src/app.module.js';
import { ClientesService } from '../src/clientes/clientes.service.js';
import { TarefasService } from '../src/tarefas/tarefas.service.js';
import { ProdutosService } from '../src/vendas/produtos.service.js';
import { VendasService } from '../src/vendas/vendas.service.js';

const variaveisSchema = z.object({
  AMBIENTE: z.literal('demo', { error: 'O seed de demonstração só roda com AMBIENTE=demo.' }),
  DEMO_UNIDADE_ID: z.uuid('Informe DEMO_UNIDADE_ID (saída do seed da identidade).'),
  DEMO_USUARIO_ID: z.uuid('Informe DEMO_USUARIO_ID (saída do seed da identidade).'),
  DEMO_USUARIO_NOME: z.string().trim().min(2),
});

/** Dia relativo a hoje (AAAA-MM-DD) no fuso de São Paulo, o mesmo dos serviços (venda no futuro é recusada). */
function dia(deslocamentoEmDias: number): string {
  return new Date(Date.now() + deslocamentoEmDias * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  });
}

function email(nome: string): string {
  return `${nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '.')}@example.com`;
}

/** Produtos genéricos (sem nome comercial real): [nome, preço, custo] em centavos. */
const PRODUTOS: [string, number, number][] = [
  ['Hidratante facial (exemplo)', 8990, 5400],
  ['Sabonete facial (exemplo)', 5490, 3300],
  ['Protetor solar FPS 30 (exemplo)', 7990, 4800],
  ['Batom cremoso (exemplo)', 4990, 3000],
  ['Máscara de cílios (exemplo)', 5990, 3600],
  ['Perfume floral (exemplo)', 15990, 9600],
];

function cliente(
  numero: number,
  nome: string,
  tipoDePele: CriarCliente['tipoDePele'],
  necessidades: CriarCliente['necessidades'],
  interesses: CriarCliente['interesses'],
  canalPreferido: CriarCliente['canalPreferido'],
): CriarCliente {
  return {
    nome,
    telefone: `(11) 90000-${String(200 + numero).padStart(4, '0')}`,
    email: email(nome),
    tipoDePele,
    necessidades,
    interesses,
    canalPreferido,
    maioridadeConfirmada: true,
  };
}

const CLIENTES: CriarCliente[] = [
  cliente(1, 'Olívia Exemplo', 'seca', ['hidratacao', 'linhas_finas_e_firmeza'], ['cuidados_com_a_pele'], 'whatsapp'),
  cliente(2, 'Priscila Fictícia', 'oleosa', ['oleosidade', 'cravos_e_poros'], ['maquiagem'], 'whatsapp'),
  cliente(3, 'Regina Demonstração', 'mista', ['manchas', 'protecao_solar'], ['cuidados_com_a_pele'], 'ligacao'),
  cliente(4, 'Sabrina Teste', 'normal', ['luminosidade'], ['maquiagem', 'fragrancias'], 'presencial'),
  cliente(5, 'Tereza Exemplo', 'seca', ['area_dos_olhos'], ['cuidados_com_a_pele'], 'email'),
  cliente(6, 'Vera Fictícia', 'mista', ['hidratacao'], ['fragrancias', 'corpo_e_banho'], 'whatsapp'),
  cliente(7, 'Wanda Demonstração', 'oleosa', ['oleosidade'], ['maquiagem'], 'whatsapp'),
  cliente(8, 'Yara Teste', 'normal', ['protecao_solar'], ['cuidados_com_a_pele', 'corpo_e_banho'], 'presencial'),
  cliente(9, 'Zélia Exemplo', 'seca', ['hidratacao', 'manchas'], ['cuidados_com_a_pele'], 'ligacao'),
  cliente(10, 'Alice Fictícia', 'mista', ['cravos_e_poros'], ['maquiagem'], 'whatsapp'),
];

/**
 * Vendas: [cliente (índice), dias atrás, itens [produto (índice), quantidade], recebido]. "total" recebe tudo no
 * mesmo dia; "metade" deixa saldo a receber; "nada" fica toda a receber.
 */
const VENDAS: [number, number, [number, number][], 'total' | 'metade' | 'nada'][] = [
  [
    0,
    52,
    [
      [0, 1],
      [1, 1],
    ],
    'total',
  ],
  [1, 47, [[3, 2]], 'total'],
  [
    2,
    40,
    [
      [2, 1],
      [0, 1],
    ],
    'total',
  ],
  [3, 35, [[5, 1]], 'metade'],
  [4, 30, [[0, 1]], 'total'],
  [
    5,
    26,
    [
      [5, 1],
      [3, 1],
    ],
    'total',
  ],
  [6, 21, [[4, 2]], 'nada'],
  [7, 17, [[2, 2]], 'total'],
  [
    8,
    12,
    [
      [0, 1],
      [2, 1],
    ],
    'metade',
  ],
  [
    9,
    9,
    [
      [3, 1],
      [4, 1],
    ],
    'total',
  ],
  [0, 6, [[1, 2]], 'total'],
  [2, 4, [[5, 1]], 'nada'],
  [
    5,
    2,
    [
      [0, 1],
      [3, 1],
    ],
    'metade',
  ],
  [1, 0, [[4, 1]], 'nada'],
];

/** Tarefas: dados + quantos dias atrás foi concluída (null = continua aberta). */
const TAREFAS: [CriarTarefa, number | null][] = [
  [{ titulo: 'Ligar para as consultoras P1 e P2', prioridade: 'alta', prazo: dia(2) }, null],
  [{ titulo: 'Preparar a reunião de unidade do mês', prioridade: 'alta', prazo: dia(5), estado: 'em_andamento' }, null],
  [{ titulo: 'Conferir os pedidos da semana', prioridade: 'media', prazo: dia(-1) }, null],
  [{ titulo: 'Montar kit de boas-vindas para iniciantes', prioridade: 'media', prazo: dia(10) }, null],
  [{ titulo: 'Atualizar a lista de potenciais', prioridade: 'baixa', prazo: dia(7), estado: 'em_espera' }, null],
  [{ titulo: 'Agradecer as clientes do mês passado', prioridade: 'baixa', prazo: dia(-8) }, 6],
  [{ titulo: 'Enviar o reconhecimento das A3', prioridade: 'media', prazo: dia(-4) }, 3],
  [{ titulo: 'Revisar as metas do trimestre', prioridade: 'alta', descricao: 'Exemplo de tarefa sem prazo.' }, null],
];

async function executar(): Promise<void> {
  const variaveis = variaveisSchema.parse(process.env);
  const contexto: ContextoDaUnidade = {
    unidadeId: variaveis.DEMO_UNIDADE_ID,
    usuarioId: variaveis.DEMO_USUARIO_ID,
    nome: variaveis.DEMO_USUARIO_NOME,
    papel: 'diretora',
  };
  const app = await NestFactory.createApplicationContext(AppModule.registrar(lerAmbiente()), {
    logger: ['error', 'warn'],
  });
  try {
    const produtos = app.get(ProdutosService);
    const clientes = app.get(ClientesService);
    const vendas = app.get(VendasService);
    const tarefas = app.get(TarefasService);

    const produtosExistentes = await produtos.listar(
      contexto,
      listarProdutosQuerySchema.parse({ tamanhoPagina: 100, situacao: 'todos' }),
    );
    const produtoPorNome = new Map(produtosExistentes.itens.map((produto) => [produto.nome, produto]));
    for (const [nome, precoEmCentavos, custoEmCentavos] of PRODUTOS) {
      if (produtoPorNome.has(nome)) continue;
      const criado = await produtos.criar(
        contexto,
        criarProdutoSchema.parse({ nome, precoEmCentavos, custoEmCentavos }),
      );
      produtoPorNome.set(nome, criado);
    }

    const clientesExistentes = await clientes.listar(
      contexto,
      listarClientesQuerySchema.parse({ tamanhoPagina: 100, situacao: 'todas' }),
    );
    const clientePorNome = new Map(clientesExistentes.itens.map((cliente) => [cliente.nome, cliente.id]));
    for (const dados of CLIENTES) {
      if (clientePorNome.has(dados.nome)) continue;
      const criada = await clientes.criar(contexto, criarClienteSchema.parse(dados));
      clientePorNome.set(dados.nome, criada.id);
    }

    const vendasExistentes = await vendas.listar(contexto, listarVendasQuerySchema.parse({ tamanhoPagina: 1 }));
    let vendasCriadas = 0;
    if (vendasExistentes.total === 0) {
      for (const [cliente, diasAtras, itens, recebido] of VENDAS) {
        const venda = await vendas.criar(
          contexto,
          criarVendaSchema.parse({
            clienteId: clientePorNome.get(CLIENTES[cliente]!.nome),
            data: dia(-diasAtras),
            itens: itens.map(([produto, quantidade]) => {
              const escolhido = produtoPorNome.get(PRODUTOS[produto]![0])!;
              return {
                produtoId: escolhido.id,
                quantidade,
                precoUnitarioEmCentavos: escolhido.precoEmCentavos,
                custoUnitarioEmCentavos: escolhido.custoEmCentavos ?? null,
              };
            }),
          }),
        );
        const total = itens.reduce((soma, [produto, quantidade]) => soma + PRODUTOS[produto]![1] * quantidade, 0);
        const valor = recebido === 'total' ? total : recebido === 'metade' ? Math.round(total / 2) : 0;
        if (valor > 0) {
          await vendas.registrarRecebimento(
            contexto,
            venda.id,
            registrarRecebimentoSchema.parse({ data: dia(-diasAtras), valorEmCentavos: valor }),
          );
        }
        vendasCriadas += 1;
      }
    }

    const tarefasExistentes = await tarefas.listar(
      contexto,
      listarTarefasQuerySchema.parse({ tamanhoPagina: 100, estado: 'todas' }),
    );
    const titulos = new Set(tarefasExistentes.itens.map((tarefa) => tarefa.titulo));
    let tarefasCriadas = 0;
    for (const [dados, concluidaHaDias] of TAREFAS) {
      if (titulos.has(dados.titulo)) continue;
      const criada = await tarefas.criar(contexto, criarTarefaSchema.parse(dados));
      if (concluidaHaDias !== null) {
        await tarefas.concluir(
          contexto,
          criada.id,
          concluirTarefaSchema.parse({ concluidaEm: dia(-concluidaHaDias), resultado: 'Feito (exemplo).' }),
        );
      }
      tarefasCriadas += 1;
    }

    console.log(
      `Execução: ${produtoPorNome.size} produtos e ${clientePorNome.size} clientes na unidade; ${vendasCriadas} vendas e ` +
        `${tarefasCriadas} tarefas criadas agora.`,
    );
  } finally {
    await app.close();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  executar().catch((erro: unknown) => {
    console.error('Falha no seed da execução:', erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
