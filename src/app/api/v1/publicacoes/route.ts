import { z } from "zod";
import { dataParam, opcoesCors, responderApi } from "@/lib/api";
import { buscarPublicacoes } from "@/lib/consultas";
import { FiltroSchema } from "@/lib/filtro";

const Parametros = z.object({
  q: z.string().max(300).optional(),
  de: dataParam,
  ate: dataParam,
  caderno: z.string().max(50).optional(),
  orgao: z.string().max(200).optional(),
  categoria: z.string().max(60).optional(),
  sefaz: z.enum(["0", "1"]).optional(),
  escalao: z.coerce.number().int().min(1).max(2).optional(),
  pagina: z.coerce.number().int().min(1).max(500).default(1),
  por_pagina: z.coerce.number().int().min(1).max(100).default(20),
});

export function GET(req: Request) {
  return responderApi(
    req,
    async (db, url) => {
      const p = Parametros.parse(Object.fromEntries(url.searchParams));
      const filtro = FiltroSchema.parse({
        cadernos: p.caderno ? [p.caderno.toUpperCase()] : [],
        orgaos: p.orgao ? [p.orgao] : [],
        categorias: p.categoria ? [p.categoria] : [],
        envolve_sefaz: p.sefaz === undefined ? null : p.sefaz === "1",
        escalao_max: p.escalao ?? null,
      });
      return buscarPublicacoes(db, {
        q: p.q,
        de: p.de,
        ate: p.ate,
        filtro,
        pagina: p.pagina,
        porPagina: p.por_pagina,
      });
    },
    { cacheSegundos: 120 },
  );
}

export const OPTIONS = opcoesCors;
