import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { AUDIENCIA_RELAY } from "./http";

/** Emissor dos tokens OIDC do GitHub Actions. */
export const EMISSOR_GITHUB = "https://token.actions.githubusercontent.com";

/** Só os endereços que a coleta usa: nada de proxy aberto. */
const CAMINHO_PERMITIDO =
  /^\/(apifront\/portal\/edicoes\/(edicoes_from_data\/\d{4}-\d{2}-\d{2}\.json|ultimas_edicoes\.json|publicacoes_ver_conteudo\/\d+)|html\/\d+\.html)$/;

export function caminhoPermitido(caminho: string): boolean {
  return CAMINHO_PERMITIDO.test(caminho);
}

/**
 * Repositório cuja rotina pode usar o retransmissor: DOE_RELAY_REPOSITORIO ou, por padrão, o repositório
 * de onde a Vercel fez o deploy. Sem nenhum dos dois, o retransmissor fica desligado.
 */
export function repositorioAutorizado(env: Record<string, string | undefined> = process.env): string | null {
  if (env.DOE_RELAY_REPOSITORIO) return env.DOE_RELAY_REPOSITORIO;
  if (env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG) return `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}`;
  return null;
}

let chavesGithub: JWTVerifyGetKey | null = null;

/** Confere o token OIDC: assinado pelo GitHub, para esta audiência, emitido para o repositório autorizado. */
export async function chamadorAutorizado(
  autorizacao: string | null,
  repositorio: string,
  chaves?: JWTVerifyGetKey,
): Promise<boolean> {
  const token = autorizacao?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return false;
  chaves ??= chavesGithub ??= createRemoteJWKSet(new URL(`${EMISSOR_GITHUB}/.well-known/jwks`));
  try {
    const { payload } = await jwtVerify(token, chaves, { issuer: EMISSOR_GITHUB, audience: AUDIENCIA_RELAY });
    return typeof payload.repository === "string" && payload.repository.toLowerCase() === repositorio.toLowerCase();
  } catch {
    return false;
  }
}
