import { z } from "zod";
import { type Db, db as dbPadrao } from "./db/conexao";
import { consumirLimite, ipDoPedido } from "./limite";

export const LIMITE_POR_MINUTO = Number(process.env.API_LIMITE_POR_MINUTO ?? 60);

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export class ErroApi extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Envolve um handler da API pública: limite por IP, CORS, cache e erros em JSON. */
export async function responderApi(
  req: Request,
  fn: (db: Db, url: URL) => Promise<unknown>,
  opcoes: { cacheSegundos?: number; db?: Db } = {},
): Promise<Response> {
  const db = opcoes.db ?? dbPadrao();
  const cabecalhos: Record<string, string> = { ...CORS };
  try {
    const lim = await consumirLimite(db, `api:${ipDoPedido(req)}`, LIMITE_POR_MINUTO, 60);
    cabecalhos["x-ratelimit-limit"] = String(LIMITE_POR_MINUTO);
    cabecalhos["x-ratelimit-remaining"] = String(lim.restante);
    if (!lim.ok) {
      cabecalhos["retry-after"] = String(lim.reiniciaEm);
      throw new ErroApi(429, `Limite de ${LIMITE_POR_MINUTO} requisições por minuto atingido.`);
    }
    const corpo = await fn(db, new URL(req.url));
    const cache = opcoes.cacheSegundos ?? 300;
    cabecalhos["cache-control"] = `public, max-age=60, s-maxage=${cache}, stale-while-revalidate=${cache}`;
    return Response.json(corpo, { headers: cabecalhos });
  } catch (e) {
    if (e instanceof ErroApi) return Response.json({ erro: e.message }, { status: e.status, headers: cabecalhos });
    if (e instanceof z.ZodError) {
      return Response.json(
        { erro: "Parâmetros inválidos.", detalhes: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) },
        { status: 400, headers: cabecalhos },
      );
    }
    console.error(e);
    return Response.json({ erro: "Erro interno." }, { status: 500, headers: cabecalhos });
  }
}

export function opcoesCors(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export const dataParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "use AAAA-MM-DD")
  .optional();
export const idParam = z.coerce.number().int().positive();
