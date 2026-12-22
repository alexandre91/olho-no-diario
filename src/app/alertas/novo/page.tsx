import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EditorBoletim } from "@/components/EditorBoletim";
import { db } from "@/lib/db/conexao";
import { dadosDoEditor } from "@/lib/editor";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Novo alerta", robots: { index: false } };

export default async function NovoAlerta() {
  if (!(await perfilAtual())) redirect("/entrar?destino=/alertas/novo");
  const dados = await dadosDoEditor(db());
  return (
    <>
      <h1>Novo alerta</h1>
      <p>
        Um alerta junta, no seu e-mail diário, as publicações que casarem com o filtro. Descreva o que quer acompanhar e deixe a
        IA montar os critérios, ou preencha à mão.
      </p>
      <EditorBoletim tipo="alerta" {...dados} />
    </>
  );
}
