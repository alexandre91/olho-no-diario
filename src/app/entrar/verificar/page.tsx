import type { Metadata } from "next";
import { confirmarAcesso } from "@/app/acoes";

export const metadata: Metadata = { title: "Confirmar acesso", robots: { index: false } };

/** A confirmação é por botão (POST): antivírus de e-mail que abrem links sozinhos não gastam o token. */
export default async function Verificar({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) return <p className="erro">Link incompleto. Copie o endereço inteiro do e-mail.</p>;
  return (
    <>
      <h1>Confirmar acesso</h1>
      <p>Clique para entrar no Olho no Diário.</p>
      <form action={confirmarAcesso}>
        <input type="hidden" name="token" value={token} />
        <button type="submit">Entrar</button>
      </form>
    </>
  );
}
