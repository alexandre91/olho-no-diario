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

/** Busca direta no DOE, sem limite de taxa nem novas tentativas (usada pelo retransmissor). */
export function buscarDireto(caminho: string, timeoutMs: number): Promise<string> {
  return getUmaVez(DOE_BASE + caminho, timeoutMs);
}

/*
 * Retransmissor. O servidor do DOE recusa conexões de fora do Brasil, e o GitHub Actions roda nos EUA.
 * Com DOE_RELAY_URL definido, os pedidos vão ao endpoint /api/interno/doe do próprio site, que roda na
 * Vercel em São Paulo. A rotina se identifica com o token OIDC que o GitHub emite para este repositório.
 */
export const AUDIENCIA_RELAY = "olho-no-diario-doe";
const RELAY_URL = process.env.DOE_RELAY_URL || undefined;
let tokenOidc: { valor: string; ate: number } | null = null;

async function tokenDoGithub(): Promise<string> {
  if (tokenOidc && Date.now() < tokenOidc.ate) return tokenOidc.valor;
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const chave = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !chave) throw new Error("DOE_RELAY_URL exige o token OIDC do GitHub Actions (permissions: id-token: write)");
  const r = await fetch(`${url}&audience=${AUDIENCIA_RELAY}`, { headers: { Authorization: `Bearer ${chave}` } });
  if (!r.ok) throw new Error(`Token OIDC do GitHub: HTTP ${r.status}`);
  const { value } = (await r.json()) as { value: string };
  tokenOidc = { valor: value, ate: Date.now() + 4 * 60_000 }; // renova antes de expirar
  return value;
}

async function getViaRelay(url: string, timeoutMs: number, renovarToken = true): Promise<string> {
  const caminho = url.slice(DOE_BASE.length);
  let r: Response;
  try {
    r = await fetch(`${RELAY_URL}?c=${encodeURIComponent(caminho)}`, {
      headers: { Authorization: `Bearer ${await tokenDoGithub()}`, "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ErroHttp(`Retransmissor sem resposta para ${url}: ${e instanceof Error ? e.message : e}`, null, url);
  }
  const corpo = await r.text();
  if (r.ok) return corpo;
  if (r.status === 401 && renovarToken) {
    tokenOidc = null;
    return getViaRelay(url, timeoutMs, false);
  }
  throw new ErroHttp(`HTTP ${r.status} em ${url} (via retransmissor): ${corpo.slice(0, 120)}`, r.status, url);
}

/** GET com limite de taxa, tempo máximo e novas tentativas para falhas de rede e erros 5xx. */
export async function getTexto(caminhoOuUrl: string, opcoes: { tentativas?: number; timeoutMs?: number } = {}): Promise<string> {
  const url = caminhoOuUrl.startsWith("http") ? caminhoOuUrl : DOE_BASE + caminhoOuUrl;
  const viaRelay = RELAY_URL !== undefined && url.startsWith(DOE_BASE + "/");
  const tentativas = opcoes.tentativas ?? 4;
  let ultimoErro: unknown;
  for (let i = 0; i < tentativas; i++) {
    await aguardarVez();
    try {
      const timeoutMs = opcoes.timeoutMs ?? 30_000;
      return await (viaRelay ? getViaRelay(url, timeoutMs) : getUmaVez(url, timeoutMs));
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
