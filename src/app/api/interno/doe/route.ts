import { buscarDireto, ErroHttp } from "@/lib/doe/http";
import { caminhoPermitido, chamadorAutorizado, repositorioAutorizado } from "@/lib/doe/relay";

/**
 * Retransmissor do DOE para a rotina do GitHub Actions.
 *
 * O servidor do Diário Oficial recusa conexões de fora do Brasil, e o GitHub Actions roda nos EUA. Este
 * endpoint roda na Vercel em São Paulo (vercel.json: gru1), busca só os endereços que a coleta usa e só
 * atende a rotina deste repositório, que se identifica com o token OIDC emitido pelo GitHub.
 * O limite de taxa fica do lado da rotina (DOE_INTERVALO_MS).
 */
export const maxDuration = 30;

export async function GET(req: Request) {
  const repositorio = repositorioAutorizado();
  if (!repositorio) return new Response("Não encontrado.", { status: 404 });
  if (!(await chamadorAutorizado(req.headers.get("authorization"), repositorio))) {
    return new Response("Não autorizado.", { status: 401 });
  }
  const caminho = new URL(req.url).searchParams.get("c") ?? "";
  if (!caminhoPermitido(caminho)) return new Response("Caminho não permitido.", { status: 400 });

  try {
    const corpo = await buscarDireto(caminho, 25_000);
    return new Response(corpo, {
      headers: {
        "Content-Type": caminho.endsWith(".json") ? "application/json; charset=utf-8" : "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    // Erro do DOE repassa o status (404 não é tentado de novo); falha de rede vira 504, que é.
    const status = e instanceof ErroHttp && e.status && e.status >= 400 ? e.status : 504;
    return new Response(e instanceof Error ? e.message : "Falha ao buscar no DOE.", { status });
  }
}
