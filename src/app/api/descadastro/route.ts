import { db } from "@/lib/db/conexao";
import { descadastrar } from "@/lib/perfis";

/** Descadastro em um clique (RFC 8058): o cliente de e-mail faz POST neste endereço, do cabeçalho List-Unsubscribe. */
export async function POST(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const p = t ? await descadastrar(db(), t) : null;
  return new Response(p ? "Descadastrado." : "Link inválido.", { status: p ? 200 : 404 });
}
