/**
 * Universidade MK no perfil da consultora (PDF: "perfil ligado a treinamentos, tarefas, agenda e plano"): o
 * progresso dela e o status em cada curso do catálogo, com a marcação individual. Componente de servidor.
 * Os cursos são de outro serviço (desenvolvimento): se ele cair, só esta seção mostra o aviso e o perfil abre.
 */
import { formatarDia, ROTULOS_DAS_CATEGORIAS, type Curso, type RegistroDeCurso } from '@central/contratos';
import Link from 'next/link';
import { buscarNaApiSeDisponivel } from '../lib/api-servidor';
import type { SessaoDaCentral } from '../lib/sessao';
import { progressoDaConsultora, registrosPor, statusDe } from '../lib/universidade';
import { ChipDoStatusDoCurso } from './Curso';
import { RegistrarCurso } from './RegistrarCurso';
import ui from './ui.module.css';

export async function CursosDaConsultora({
  sessao,
  consultoraId,
  arquivada,
}: {
  sessao: SessaoDaCentral;
  consultoraId: string;
  arquivada: boolean;
}) {
  if (!sessao.pode({ curso: ['ler'] })) return null;
  const [cursos, registros] = await Promise.all([
    buscarNaApiSeDisponivel<Curso[]>('/api/cursos'),
    buscarNaApiSeDisponivel<RegistroDeCurso[]>(`/api/cursos/registros?consultoraId=${consultoraId}`),
  ]);
  // Lista dos cursos ativos do catálogo, ou null se o serviço estiver fora do ar.
  const lista = cursos !== null && registros !== null ? cursos : null;
  const porCurso = registrosPor(registros ?? [], 'cursoId');
  const progresso = lista ? progressoDaConsultora(lista, registros ?? []) : null;
  // Consultora arquivada fica só para consulta: a marcação é para quem está na equipe.
  const podeRegistrar = sessao.pode({ curso: ['registrar'] }) && !arquivada;

  return (
    <section className={ui.cartao} aria-labelledby="titulo-cursos">
      <h2 className={ui.secaoTitulo} id="titulo-cursos">
        Universidade MK
      </h2>
      {progresso && progresso.total > 0 ? (
        <p className={ui.texto}>
          {progresso.concluidos} de {progresso.total} {progresso.total === 1 ? 'curso concluído' : 'cursos concluídos'}.
        </p>
      ) : null}
      <div className={ui.envoltorioTabela}>
        <table className={ui.tabela}>
          <thead>
            <tr>
              <th scope="col">Curso</th>
              <th scope="col" className={ui.colunaOpcional}>
                Categoria
              </th>
              <th scope="col">Status</th>
              <th scope="col" className={ui.colunaOpcional}>
                Concluído em
              </th>
              {podeRegistrar ? (
                <th scope="col">
                  <span className="somente-leitor-de-tela">Ação</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {lista === null ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  Não foi possível carregar os cursos agora. Tente de novo em instantes.
                </td>
              </tr>
            ) : lista.length === 0 ? (
              <tr>
                <td className={ui.vazio} colSpan={5}>
                  O catálogo ainda não tem cursos. <Link href="/universidade">Abrir a Universidade MK</Link>
                </td>
              </tr>
            ) : (
              lista.map((curso) => {
                const registro = porCurso.get(curso.id);
                return (
                  <tr key={curso.id}>
                    <td className={ui.textoLivre}>
                      <Link href={`/universidade/${curso.id}`}>{curso.titulo}</Link>
                    </td>
                    <td className={ui.colunaOpcional}>{ROTULOS_DAS_CATEGORIAS[curso.categoria]}</td>
                    <td>
                      <ChipDoStatusDoCurso status={statusDe(registro)} />
                    </td>
                    <td className={ui.colunaOpcional}>{formatarDia(registro?.concluidoEm)}</td>
                    {podeRegistrar ? (
                      <td>
                        <RegistrarCurso
                          cursoId={curso.id}
                          consultoraId={consultoraId}
                          registro={registro}
                          descricao={curso.titulo}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
