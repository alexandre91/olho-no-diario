import { opcoesCors } from "@/lib/api";
import { LISTA_CATEGORIAS } from "@/lib/categorias";

export function GET() {
  const site = process.env.SITE_URL ?? "https://olhonodiario.com.br";
  return Response.json(
    {
      nome: "Olho no Diário — API aberta do Diário Oficial do Estado da Bahia (não oficial)",
      fonte: "https://dool.egba.ba.gov.br (EGBA). O texto com validade jurídica é o publicado no DOE.",
      limite: `${process.env.API_LIMITE_POR_MINUTO ?? 60} requisições por minuto por IP`,
      documentacao: `${site}/api`,
      rotas: {
        "GET /api/v1/edicoes?de=AAAA-MM-DD&ate=AAAA-MM-DD&limite=30": "Edições publicadas",
        "GET /api/v1/edicoes/{id}": "Edição com o índice de publicações",
        "GET /api/v1/publicacoes?q=&de=&ate=&caderno=&orgao=&categoria=&sefaz=1&escalao=2&pagina=1&por_pagina=20":
          "Busca de publicações (texto sem acento ou com, aspas para frase exata)",
        "GET /api/v1/publicacoes/{id}": "Publicação com texto integral e classificação",
      },
      categorias: LISTA_CATEGORIAS,
      arquivo_completo: "Ramo `dados` do repositório no GitHub: um JSON comprimido por edição desde 2026-01-01",
    },
    { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } },
  );
}

export const OPTIONS = opcoesCors;
