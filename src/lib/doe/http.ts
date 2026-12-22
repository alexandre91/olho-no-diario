import https from "node:https";
import tls from "node:tls";
import { GEOTRUST_TLS_RSA_CA_G1 } from "./certificados";

export const DOE_BASE = "https://dool.egba.ba.gov.br";

const USER_AGENT =
  process.env.DOE_USER_AGENT ??
  "OlhoNoDiario/0.1 (+https://olhonodiario.com.br/sobre; boletim aberto, coleta educada)";

const agente = new https.Agent({
  keepAlive: true,
  maxSockets: 4,
  ca: [...tls.rootCertificates, GEOTRUST_TLS_RSA_CA_G1],
});

/** Intervalo mínimo entre o início de duas requisições (padrão 500 ms, até 2 por segundo). */
const INTERVALO_MS = Number(process.env.DOE_INTERVALO_MS ?? 500);
let proximoHorario = 0;

async function aguardarVez(): Promise<void> {
  const agora = Date.now();
  const minha = Math.max(agora, proximoHorario);
  proximoHorario = minha + INTERVALO_MS;
  if (minha > agora) await new Promise((r) => setTimeout(r, minha - agora));
}

export class ErroHttp extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly url: string,
  ) {
    super(message);
  }
}

function getUmaVez(url: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        agent: agente,
        headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/json;q=0.9,*/*;q=0.8" },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const destino = new URL(res.headers.location, url).toString();
          getUmaVez(destino, timeoutMs).then(resolve, reject);
          return;
        }
        const partes: Buffer[] = [];
        res.on("data", (c: Buffer) => partes.push(c));
        res.on("end", () => {
          const corpo = Buffer.concat(partes).toString("utf8");
          if (status >= 200 && status < 300) resolve(corpo);
          else reject(new ErroHttp(`HTTP ${status} em ${url}`, status, url));
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new ErroHttp(`Tempo esgotado em ${url}`, null, url)));
    req.on("error", reject);
  });
}

/** GET com limite de taxa, tempo máximo e novas tentativas para falhas de rede e erros 5xx. */
export async function getTexto(caminhoOuUrl: string, opcoes: { tentativas?: number; timeoutMs?: number } = {}): Promise<string> {
  const url = caminhoOuUrl.startsWith("http") ? caminhoOuUrl : DOE_BASE + caminhoOuUrl;
  const tentativas = opcoes.tentativas ?? 4;
  let ultimoErro: unknown;
  for (let i = 0; i < tentativas; i++) {
    await aguardarVez();
    try {
      return await getUmaVez(url, opcoes.timeoutMs ?? 30_000);
    } catch (e) {
      ultimoErro = e;
      const status = e instanceof ErroHttp ? e.status : null;
      if (status !== null && status >= 400 && status < 500 && status !== 429) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
  throw ultimoErro;
}

export async function getJson<T>(caminho: string): Promise<T> {
  const texto = await getTexto(caminho);
  try {
    return JSON.parse(texto) as T;
  } catch {
    throw new ErroHttp(`Resposta não é JSON em ${caminho}: ${texto.slice(0, 120)}`, null, caminho);
  }
}
