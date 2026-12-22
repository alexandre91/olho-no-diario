import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EditorBoletim } from "@/components/EditorBoletim";
import { db } from "@/lib/db/conexao";
import { dadosDoEditor } from "@/lib/editor";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Novo boletim", robots: { index: false } };

export default async function NovoBoletim() {
  if (!(await perfilAtual())) redirect("/entrar?destino=/boletins/novo");
  const dados = await dadosDoEditor(db());
  return (
    <>
      <h1>Novo boletim</h1>
      <p>
        Um boletim tem uma ou mais seções, cada uma com seu filtro. Quem tiver o link pode assinar. Publicações que casarem com
        mais de uma seção aparecem só na primeira.
      </p>
      <EditorBoletim tipo="boletim" {...dados} />
    </>
  );
}
