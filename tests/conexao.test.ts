import { describe, expect, it } from "vitest";
import { sslPadrao } from "@/lib/db/conexao";

describe("sslPadrao", () => {
  it("exige TLS em banco remoto", () => {
    expect(sslPadrao("postgresql://postgres.abc:senha@aws-0-sa-east-1.pooler.supabase.com:6543/postgres")).toBe("require");
  });
  it("dispensa TLS em banco local", () => {
    expect(sslPadrao("postgres://postgres:postgres@127.0.0.1:54329/postgres")).toBe(false);
    expect(sslPadrao("postgres://u:p@localhost/db")).toBe(false);
    expect(sslPadrao("postgres://u:p@[::1]:5432/db")).toBe(false);
  });
  it("respeita sslmode explícito", () => {
    expect(sslPadrao("postgres://u:p@127.0.0.1:54329/postgres?sslmode=disable")).toBeUndefined();
    expect(sslPadrao("postgres://u:p@db.exemplo.com/postgres?sslmode=verify-full")).toBeUndefined();
  });
});
