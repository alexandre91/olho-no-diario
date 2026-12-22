import Anthropic from "@anthropic-ai/sdk";

/** Triagem de todas as publicações do dia: barata e rápida. */
export const MODELO_TRIAGEM = process.env.MODELO_TRIAGEM ?? "claude-haiku-5-5";
/** Redação do boletim editorial e conversão de pedidos em filtros. */
export const MODELO_EDITORIAL = process.env.MODELO_EDITORIAL ?? "claude-opus-5-5";
/** Recusas do classificador de segurança são refeitas no servidor por um modelo alternativo. */
export const BETA_FALLBACK = "server-side-fallback-2026-07-01";

let cliente: Anthropic | null = null;

/** Cliente da API (credencial por ANTHROPIC_API_KEY, que fica nos segredos do GitHub e da Vercel). */
export function clienteIa(): Anthropic {
  cliente ??= new Anthropic({ maxRetries: 4, timeout: 10 * 60 * 1000 });
  return cliente;
}

export function iaConfigurada(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export type Uso = { entrada: number; saida: number; cache: number };

export function somarUso(total: Uso, u: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null }) {
  total.entrada += u.input_tokens ?? 0;
  total.saida += u.output_tokens ?? 0;
  total.cache += u.cache_read_input_tokens ?? 0;
}
