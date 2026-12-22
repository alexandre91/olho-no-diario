import postgres from "postgres";

/** Acesso mínimo ao banco, com SQL parametrizado ($1, $2…). Implementado com postgres.js e, nos testes, com PGlite. */
export interface Db {
  query<T = Record<string, unknown>>(texto: string, params?: unknown[]): Promise<T[]>;
  /** Vários comandos sem parâmetros (migrações). */
  executar(texto: string): Promise<void>;
  transacao<R>(fn: (tx: Db) => Promise<R>): Promise<R>;
  fechar(): Promise<void>;
}

type Sql = postgres.Sql | postgres.TransactionSql;

function embrulhar(sql: Sql, raiz: postgres.Sql | null): Db {
  return {
    async query<T>(texto: string, params: unknown[] = []) {
      const linhas = await sql.unsafe(texto, params as postgres.ParameterOrJSON<never>[]);
      return [...linhas] as T[];
    },
    async executar(texto: string) {
      await sql.unsafe(texto).simple();
    },
    async transacao<R>(fn: (tx: Db) => Promise<R>) {
      if (!raiz) return fn(this as Db); // já dentro de uma transação
      return (await raiz.begin((tx) => fn(embrulhar(tx, null)))) as R;
    },
    async fechar() {
      if (raiz) await raiz.end({ timeout: 5 });
    },
  };
}

export function conectar(url = process.env.DATABASE_URL, opcoes: { max?: number } = {}): Db {
  if (!url) throw new Error("DATABASE_URL não definida");
  const sql = postgres(url, {
    ssl: sslPadrao(url),
    max: opcoes.max ?? 4,
    prepare: false, // compatível com o pooler do Supabase (modo transação)
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
  });
  return embrulhar(sql, sql);
}

/**
 * Sem sslmode na URL, o postgres.js conecta sem criptografia, e a senha do banco
 * atravessaria a internet em claro. Banco remoto passa a exigir TLS; o local, não.
 * Um sslmode explícito na URL prevalece.
 */
export function sslPadrao(url: string): "require" | false | undefined {
  if (/[?&]sslmode=/.test(url)) return undefined;
  const host = url.match(/@(\[[^\]]+\]|[^:/?]+)/)?.[1] ?? "";
  return ["localhost", "127.0.0.1", "[::1]"].includes(host) ? false : "require";
}

let compartilhada: Db | null = null;

/** Conexão única por processo (servidor Next.js). */
export function db(): Db {
  compartilhada ??= conectar(undefined, { max: 3 });
  return compartilhada;
}

/** Troca a conexão compartilhada (testes). */
export function usarDb(d: Db | null): void {
  compartilhada = d;
}
