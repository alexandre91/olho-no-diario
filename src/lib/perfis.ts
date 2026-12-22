import { createHash, randomBytes } from "node:crypto";
import { config } from "./config";
import type { Db } from "./db/conexao";

export type Perfil = {
  id: number;
  email: string;
  nome: string | null;
  confirmado_em: string | null;
  descadastrado_em: string | null;
  token_descadastro: string;
  admin: boolean;
};

const COLUNAS = "id, email, nome, confirmado_em, descadastrado_em, token_descadastro, admin";

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailValido(email: string): boolean {
  return /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(email) && email.length <= 254;
}

const tokenAleatorio = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function obterOuCriarPerfil(db: Db, email: string): Promise<Perfil> {
  const e = normalizarEmail(email);
  const admin = config.admins.includes(e);
  const [p] = await db.query<Perfil>(
    `insert into perfis (email, token_descadastro, admin) values ($1, $2, $3)
     on conflict (email) do update set admin = perfis.admin or excluded.admin
     returning ${COLUNAS}`,
    [e, tokenAleatorio(), admin],
  );
  return p;
}

export async function perfilPorId(db: Db, id: number): Promise<Perfil | null> {
  const [p] = await db.query<Perfil>(`select ${COLUNAS} from perfis where id = $1`, [id]);
  return p ?? null;
}

/** Cria um token de uso único. Devolve o token em claro (vai no link do e-mail); o banco guarda só o hash. */
export async function criarToken(
  db: Db,
  perfilId: number,
  finalidade: "login" | "confirmacao",
  destino: string | null,
): Promise<string> {
  const token = tokenAleatorio();
  const minutos = finalidade === "login" ? 60 : 7 * 24 * 60;
  await db.query(
    `insert into tokens (hash, perfil_id, finalidade, destino, expira_em)
     values ($1, $2, $3, $4, now() + ($5::int * interval '1 minute'))`,
    [hashToken(token), perfilId, finalidade, destino, minutos],
  );
  return token;
}

/** Consome o token: marca como usado, confirma o e-mail e reativa a assinatura. */
export async function consumirToken(db: Db, token: string): Promise<{ perfil: Perfil; destino: string | null } | null> {
  return db.transacao(async (tx) => {
    const [t] = await tx.query<{ perfil_id: number; destino: string | null; finalidade: string }>(
      `update tokens set usado_em = now()
       where hash = $1 and usado_em is null and expira_em > now()
       returning perfil_id, destino, finalidade`,
      [hashToken(token)],
    );
    if (!t) return null;
    const [perfil] = await tx.query<Perfil>(
      `update perfis set confirmado_em = coalesce(confirmado_em, now()), descadastrado_em = null
       where id = $1 returning ${COLUNAS}`,
      [t.perfil_id],
    );
    return { perfil, destino: t.destino };
  });
}

export async function descadastrar(db: Db, tokenDescadastro: string): Promise<Perfil | null> {
  const [p] = await db.query<Perfil>(
    `update perfis set descadastrado_em = coalesce(descadastrado_em, now())
     where token_descadastro = $1 returning ${COLUNAS}`,
    [tokenDescadastro],
  );
  return p ?? null;
}

/** Apaga a conta e tudo o que é dela (alertas pessoais, assinaturas, envios). Boletins compartilhados ficam sem dono. */
export async function apagarConta(db: Db, perfilId: number): Promise<void> {
  await db.transacao(async (tx) => {
    await tx.query("delete from boletins where dono_id = $1 and pessoal", [perfilId]);
    await tx.query("delete from perfis where id = $1", [perfilId]);
  });
}
