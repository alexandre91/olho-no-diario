import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { alternarAssinatura, apagar } from "@/app/acoes";
import { EditorBoletim } from "@/components/EditorBoletim";
import { assinaturasDoPerfil, boletimPorId } from "@/lib/boletins/repositorio";
import { db } from "@/lib/db/conexao";
import { dadosDoEditor } from "@/lib/editor";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Editar alerta", robots: { index: false } };

export default async function EditarAlerta({ params }: { params: Promise<{ id: string }> }) {
  const perfil = await perfilAtual();
  const { id } = await params;
  if (!perfil) redirect(`/entrar?destino=/alertas/${id}`);
  const b = await boletimPorId(db(), Number(id));
  if (!b || b.dono_id !== perfil.id || !b.pessoal) notFound();
  const ativo = (await assinaturasDoPerfil(db(), perfil.id)).some((x) => x.id === b.id);
  const dados = await dadosDoEditor(db());
  return (
    <>
      <h1>{b.titulo}</h1>
      <div className="linha">
        <form action={alternarAssinatura}>
          <input type="hidden" name="boletim_id" value={b.id} />
          <input type="hidden" name="acao" value={ativo ? "cancelar" : "assinar"} />
          <button type="submit" className="secundario">
            {ativo ? "Pausar alerta" : "Retomar alerta"}
          </button>
        </form>
        <form action={apagar}>
          <input type="hidden" name="boletim_id" value={b.id} />
          <button type="submit" className="perigo">
            Apagar alerta
          </button>
        </form>
      </div>
      <EditorBoletim
        tipo="alerta"
        {...dados}
        inicial={{ id: b.id, titulo: b.titulo, descricao: b.descricao, secoes: b.secoes }}
      />
    </>
  );
}
