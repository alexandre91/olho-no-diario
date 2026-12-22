import { z } from "zod";
import { dataParam, opcoesCors, responderApi } from "@/lib/api";
import { listarEdicoes } from "@/lib/consultas";

const Parametros = z.object({
  de: dataParam,
  ate: dataParam,
  limite: z.coerce.number().int().min(1).max(366).default(30),
});

export function GET(req: Request) {
  return responderApi(req, async (db, url) => {
    const p = Parametros.parse(Object.fromEntries(url.searchParams));
    return { edicoes: await listarEdicoes(db, p) };
  });
}

export const OPTIONS = opcoesCors;
