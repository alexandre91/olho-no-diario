import { generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { AUDIENCIA_RELAY } from "@/lib/doe/http";
import { caminhoPermitido, chamadorAutorizado, EMISSOR_GITHUB, repositorioAutorizado } from "@/lib/doe/relay";

describe("caminhoPermitido", () => {
  it("aceita só os endereços da coleta", () => {
    for (const c of [
      "/apifront/portal/edicoes/edicoes_from_data/2026-12-22.json",
      "/apifront/portal/edicoes/ultimas_edicoes.json",
      "/apifront/portal/edicoes/publicacoes_ver_conteudo/1377866",
      "/html/23035.html",
    ]) {
      expect(caminhoPermitido(c), c).toBe(true);
    }
    for (const c of [
      "",
      "/",
      "//exemplo.com/x",
      "https://exemplo.com/",
      "/html/23035.html?x=1",
      "/html/../etc/passwd",
      "/apifront/portal/edicoes/publicacoes_ver_conteudo/1@exemplo.com",
      "/ver-html/23035/",
    ]) {
      expect(caminhoPermitido(c), c).toBe(false);
    }
  });
});

describe("repositorioAutorizado", () => {
  it("usa a variável explícita, depois o repositório do deploy", () => {
    expect(repositorioAutorizado({ DOE_RELAY_REPOSITORIO: "a/b", VERCEL_GIT_REPO_OWNER: "c", VERCEL_GIT_REPO_SLUG: "d" })).toBe("a/b");
    expect(repositorioAutorizado({ VERCEL_GIT_REPO_OWNER: "c", VERCEL_GIT_REPO_SLUG: "d" })).toBe("c/d");
    expect(repositorioAutorizado({})).toBeNull();
  });
});

describe("chamadorAutorizado", () => {
  let chaves: Awaited<ReturnType<typeof generateKeyPair>>;
  const getKey = async () => chaves.publicKey;
  const token = (claims: Record<string, unknown>, aud = AUDIENCIA_RELAY, exp: string | number = "5m") =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(EMISSOR_GITHUB)
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(chaves.privateKey);

  beforeAll(async () => {
    chaves = await generateKeyPair("RS256");
  });

  it("aceita o token do repositório autorizado", async () => {
    const t = await token({ repository: "alexandre91/olho-no-diario" });
    expect(await chamadorAutorizado(`Bearer ${t}`, "alexandre91/olho-no-diario", getKey)).toBe(true);
  });

  it("recusa outro repositório, outra audiência, token vencido ou ausente", async () => {
    const outro = await token({ repository: "fulano/olho-no-diario" });
    expect(await chamadorAutorizado(`Bearer ${outro}`, "alexandre91/olho-no-diario", getKey)).toBe(false);
    const aud = await token({ repository: "alexandre91/olho-no-diario" }, "outra");
    expect(await chamadorAutorizado(`Bearer ${aud}`, "alexandre91/olho-no-diario", getKey)).toBe(false);
    const vencido = await token({ repository: "alexandre91/olho-no-diario" }, AUDIENCIA_RELAY, Math.floor(Date.now() / 1000) - 60);
    expect(await chamadorAutorizado(`Bearer ${vencido}`, "alexandre91/olho-no-diario", getKey)).toBe(false);
    expect(await chamadorAutorizado(null, "alexandre91/olho-no-diario", getKey)).toBe(false);
    expect(await chamadorAutorizado("Bearer", "alexandre91/olho-no-diario", getKey)).toBe(false);
  });
});
