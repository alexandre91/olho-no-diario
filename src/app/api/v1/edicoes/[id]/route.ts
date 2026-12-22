import { ErroApi, idParam, opcoesCors, responderApi } from "@/lib/api";
import { obterEdicao } from "@/lib/consultas";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return responderApi(req, async (db) => {
    const edicao = await obterEdicao(db, idParam.parse(id));
    if (!edicao) throw new ErroApi(404, "Edição não encontrada.");
    return edicao;
  });
}

export const OPTIONS = opcoesCors;
