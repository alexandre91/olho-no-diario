import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormAcesso } from "@/components/FormAcesso";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Entrar" };

export default async function Entrar({ searchParams }: { searchParams: Promise<{ expirado?: string; destino?: string }> }) {
  const { expirado, destino } = await searchParams;
  if (await perfilAtual()) redirect(destino?.startsWith("/") ? destino : "/painel");
  return (
    <>
      <h1>Entrar ou inscrever-se</h1>
      {expirado && <p className="erro">Esse link expirou ou já foi usado. Peça um novo abaixo.</p>}
      <p>Informe seu e-mail. Mandamos um link de acesso, sem senha.</p>
      <FormAcesso destino={destino} />
    </>
  );
}
