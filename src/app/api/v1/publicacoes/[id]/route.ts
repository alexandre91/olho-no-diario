import { ErroApi, idParam, opcoesCors, responderApi } from "@/lib/api";
import { obterPublicacao } from "@/lib/consultas";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return responderApi(req, async (db) => {
    const pub = await obterPublicacao(db, idParam.parse(id));
    if (!pub) throw new ErroApi(404, "Publicação não encontrada.");
    return pub;
  });
}

export const OPTIONS = opcoesCors;
