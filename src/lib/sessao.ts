import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { config } from "./config";
import { db } from "./db/conexao";
import { type Perfil, perfilPorId } from "./perfis";

const COOKIE = "olho_sessao";
const DIAS = 60;

const chave = () => new TextEncoder().encode(config.segredoSessao);

export async function assinarSessao(perfilId: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(perfilId))
    .setIssuedAt()
    .setExpirationTime(`${DIAS}d`)
    .sign(chave());
}

export async function lerSessao(token: string | undefined): Promise<number | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, chave(), { algorithms: ["HS256"] });
    const id = Number(payload.sub);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export async function iniciarSessao(perfilId: number): Promise<void> {
  (await cookies()).set(COOKIE, await assinarSessao(perfilId), {
    httpOnly: true,
    secure: config.siteUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: DIAS * 24 * 3600,
  });
}

export async function encerrarSessao(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** Perfil logado, ou null. */
export async function perfilAtual(): Promise<Perfil | null> {
  const id = await lerSessao((await cookies()).get(COOKIE)?.value);
  return id ? perfilPorId(db(), id) : null;
}
