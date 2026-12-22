import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { apagar } from "@/app/acoes";
import { EditorBoletim } from "@/components/EditorBoletim";
import { boletimPorSlug } from "@/lib/boletins/repositorio";
import { db } from "@/lib/db/conexao";
import { dadosDoEditor } from "@/lib/editor";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Editar boletim", robots: { index: false } };

export default async function EditarBoletim({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const perfil = await perfilAtual();
  if (!perfil) redirect(`/entrar?destino=/boletins/${slug}/editar`);
  const b = await boletimPorSlug(db(), slug);
  if (!b || b.dono_id !== perfil.id) notFound();
  const dados = await dadosDoEditor(db());
  return (
    <>
      <h1>Editar: {b.titulo}</h1>
      <EditorBoletim tipo="boletim" {...dados} inicial={{ id: b.id, titulo: b.titulo, descricao: b.descricao, secoes: b.secoes }} />
      <form action={apagar} style={{ marginTop: 32 }}>
        <input type="hidden" name="boletim_id" value={b.id} />
        <button type="submit" className="perigo">
          Apagar boletim
        </button>
      </form>
    </>
  );
}
