import { createHash } from "node:crypto";
import type { Db } from "./db/conexao";

/**
 * Limite por janela fixa, guardado no Postgres (funciona com várias instâncias serverless).
 * A chave é um hash: o IP não fica gravado.
 */
export async function consumirLimite(
  db: Db,
  chaveBruta: string,
  limite: number,
  janelaSegundos: number,
): Promise<{ ok: boolean; restante: number; reiniciaEm: number }> {
  const chave = createHash("sha256").update(chaveBruta).digest("hex").slice(0, 32);
  const agora = Date.now();
  const inicioJanela = Math.floor(agora / (janelaSegundos * 1000)) * janelaSegundos * 1000;
  const [r] = await db.query<{ contagem: number }>(
    `insert into limites_api (chave, janela, contagem) values ($1, $2, 1)
     on conflict (chave, janela) do update set contagem = limites_api.contagem + 1
     returning contagem`,
    [chave, new Date(inicioJanela).toISOString()],
  );
  if (Math.random() < 0.01) {
    await db.query("delete from limites_api where janela < now() - interval '1 day'");
  }
  const reiniciaEm = Math.ceil((inicioJanela + janelaSegundos * 1000 - agora) / 1000);
  return { ok: r.contagem <= limite, restante: Math.max(0, limite - r.contagem), reiniciaEm };
}

/** IP do cliente atrás da Vercel. */
export function ipDoPedido(req: Request): string {
  const h = req.headers;
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconhecido";
}
