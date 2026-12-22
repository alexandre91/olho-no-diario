import type { Metadata } from "next";
import Link from "next/link";
import { descadastrarAcao } from "@/app/acoes";

export const metadata: Metadata = { title: "Descadastrar", robots: { index: false } };

export default async function Descadastro({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; feito?: string; invalido?: string }>;
}) {
  const { t, feito, invalido } = await searchParams;
  if (feito) {
    return (
      <>
        <h1>Pronto</h1>
        <p className="sucesso">Você não vai mais receber o Olho no Diário. Para voltar, basta entrar de novo pelo site.</p>
        <p>
          Quer apagar também seus dados? <Link href="/painel">Entre no painel</Link> e use “Apagar minha conta”.
        </p>
      </>
    );
  }
  if (invalido || !t) return <p className="erro">Link de descadastro inválido.</p>;
  return (
    <>
      <h1>Descadastrar</h1>
      <p>Confirme para parar de receber todos os e-mails do Olho no Diário.</p>
      <form action={descadastrarAcao}>
        <input type="hidden" name="t" value={t} />
        <button type="submit">Confirmar descadastro</button>
      </form>
    </>
  );
}
