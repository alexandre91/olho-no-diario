import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assinar, boletimPorSlug, salvarBoletim } from "@/lib/boletins/repositorio";
import type { Db } from "@/lib/db/conexao";
import { importarEdicao } from "@/lib/db/importar";
import { emailAcesso, emailDiario } from "@/lib/email/modelos";
import { FiltroSchema } from "@/lib/filtro";
import { triarEdicoes, type ClassificadorLote } from "@/lib/ia/triagem";
import { consumirToken, criarToken, descadastrar, obterOuCriarPerfil } from "@/lib/perfis";
import { comporDia, edicoesDoBoletim, edicoesPendentes, enviarDia, horarioDeEntrega } from "@/lib/pipeline";
import { hashTexto } from "@/lib/doe/publicacao";
import { bancoDeTeste, edicaoDeTeste } from "./apoio";

let db: Db;
let pasta: string;

const classificador: ClassificadorLote = async (pubs) =>
  pubs.map((p) => ({
    id: p.id,
    categoria: p.id === 1377672 ? "pessoal.pericia" : p.id === 1377866 ? "contratacao.dispensa" : "administrativo.outros",
    resumo: `Resumo ${p.id}`,
    envolve_sefaz: p.caminho.includes("SECRETARIA DA FAZENDA"),
    escalao: "nenhum",
    relevancia: p.id === 1377866 ? "destaque" : "normal",
    unidades_sefaz: [],
    pessoas: p.id === 1377672 ? [{ nome: "ROSAMARIA BARREIROS FERNANDEZ", cargo: null, orgao: null, movimento: "perícia" }] : [],
    total_pessoas: p.id === 1377672 ? 1 : 0,
    empresas: [],
    valor_total: p.id === 1377866 ? 4243300 : null,
  }));

beforeAll(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), "olho-emails-"));
  process.env.EMAILS_LOCAL_DIR = pasta;
  delete process.env.RESEND_API_KEY;
  process.env.SITE_URL = "https://olhonodiario.com.br";
  db = await bancoDeTeste();
  await importarEdicao(db, edicaoDeTeste());
  await triarEdicoes(db, [23035], { classificar: classificador });
});
afterAll(async () => {
  await db.fechar();
  await rm(pasta, { recursive: true, force: true });
});

describe("acesso", () => {
  it("token de uso único confirma o e-mail", async () => {
    const p = await obterOuCriarPerfil(db, " Fulano@Exemplo.com ");
    expect(p.email).toBe("fulano@exemplo.com");
    expect(p.confirmado_em).toBeNull();
    const t = await criarToken(db, p.id, "confirmacao", "/painel");
    const r = await consumirToken(db, t);
    expect(r?.perfil.confirmado_em).not.toBeNull();
    expect(r?.destino).toBe("/painel");
    expect(await consumirToken(db, t)).toBeNull();
    expect(await consumirToken(db, "inventado")).toBeNull();
  });

  it("token vencido não entra", async () => {
    const p = await obterOuCriarPerfil(db, "fulano@exemplo.com");
    const t = await criarToken(db, p.id, "login", null);
    await db.query("update tokens set expira_em = now() - interval '1 minute'");
    expect(await consumirToken(db, t)).toBeNull();
  });

  it("e-mail de acesso traz o link", () => {
    const m = emailAcesso("https://olhonodiario.com.br/entrar/verificar?token=abc", true);
    expect(m.assunto).toMatch(/Confirme/);
    expect(m.html).toContain("token=abc");
    expect(m.texto).toContain("token=abc");
  });
});

describe("rotina diária", () => {
  it("compõe, envia uma vez por pessoa e respeita o descadastro", async () => {
    // Uma pessoa confirmada com o Boletim SEFAZ e um alerta pelo nome; outra sem confirmação.
    const eu = await obterOuCriarPerfil(db, "eu@exemplo.com");
    await consumirToken(db, await criarToken(db, eu.id, "confirmacao", null));
    const naoConfirmado = await obterOuCriarPerfil(db, "pendente@exemplo.com");
    const alerta = await salvarBoletim(db, {
      donoId: eu.id,
      titulo: "Meu nome",
      descricao: "",
      pessoal: true,
      secoes: [{ id: "s1", titulo: "Meu nome", filtro: FiltroSchema.parse({ termos_algum: ["Rosamaria Barreiros"] }) }],
    });
    expect(alerta.slug).toMatch(/^a-/);

    expect(await edicoesPendentes(db, "2026-12-22")).toEqual([23035]);
    const { boletins } = await comporDia(db, "2026-12-22", [23035], { log: () => {} });
    const sefaz = (await boletimPorSlug(db, "sefaz"))!;
    await assinar(db, eu.id, sefaz.id);
    await assinar(db, naoConfirmado.id, sefaz.id);
    expect(boletins).toBe(3); // sefaz, escalao e o alerta
    expect(await edicoesPendentes(db, "2026-12-22")).toEqual([]);

    const r = await enviarDia(db, "2026-12-22", { agora: true, log: () => {} });
    expect(r).toEqual({ enviados: 1, vazios: 0, falhas: 0 });
    const arquivos = await readdir(pasta);
    expect(arquivos).toHaveLength(1);
    const html = await readFile(path.join(pasta, arquivos[0]), "utf8");
    expect(html).toContain("para: eu@exemplo.com");
    expect(html).toContain("Seus alertas");
    expect(html).toContain("ROSAMARIA BARREIROS FERNANDEZ");
    expect(html).toContain("Boletim SEFAZ");
    expect(html).toContain("List-Unsubscribe");

    // Segunda execução no mesmo dia não reenvia.
    expect(await enviarDia(db, "2026-12-22", { agora: true, log: () => {} })).toEqual({ enviados: 0, vazios: 0, falhas: 0 });

    // Descadastrado não recebe.
    await descadastrar(db, eu.token_descadastro);
    expect(await enviarDia(db, "2026-12-22", { reenviar: true, agora: true, log: () => {} })).toEqual({
      enviados: 0,
      vazios: 0,
      falhas: 0,
    });
  });

  it("monta o e-mail diário com assunto, destaques e descadastro em um clique", async () => {
    const [{ conteudo }] = await db.query<{ conteudo: never }>(
      "select eb.conteudo from edicoes_boletim eb join boletins b on b.id = eb.boletim_id where b.slug = 'sefaz'",
    );
    const m = emailDiario({ data: "2026-12-22", conteudos: [conteudo], alertas: [], tokenDescadastro: "tk" });
    expect(m.assunto.startsWith("22/12 · ")).toBe(true);
    expect(m.cabecalhos["List-Unsubscribe"]).toBe("<https://olhonodiario.com.br/api/descadastro?t=tk>");
    expect(m.cabecalhos["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(m.html).toContain("Destaques");
    expect(m.html).toContain("SEFAZ: contratações");
    expect(m.html).toContain("R$ 4,24 mi");
    expect(m.texto).toContain("Descadastrar: https://olhonodiario.com.br/descadastro?t=tk");
    expect(m.html).not.toMatch(/undefined|null/);
    // Link para a edição inteira do DOE e para a íntegra de cada ato.
    expect(m.html).toContain("DOE completo:");
    expect(m.html).toContain('href="https://dool.egba.ba.gov.br/ver-html/23035/#e:23035"');
    expect(m.html).toContain("nº 24.544, de 22/12");
    expect(m.html).toContain("Íntegra no DOE");
    expect(m.texto).toContain("DOE completo nº 24.544, de 22/12: https://dool.egba.ba.gov.br/ver-html/23035/#e:23035");
    expect(m.texto).toContain("Íntegra no DOE: https://dool.egba.ba.gov.br/apifront/portal/edicoes/publicacoes_ver_conteudo/1377866");
    expect(m.html).not.toMatch(/\p{L}…/u);
  });

  it("entrega às 7h da Bahia", () => {
    expect(horarioDeEntrega("2026-12-23").toISOString()).toBe("2026-12-23T10:00:00.000Z");
  });
});

describe("suplemento publicado depois do boletim", () => {
  it("soma-se ao boletim do dia em vez de substituí-lo", async () => {
    expect(await edicoesDoBoletim(db, "2026-12-22")).toEqual([]);
    expect(await edicoesDoBoletim(db, "2026-12-22", true)).toEqual([23035]);

    const base = edicaoDeTeste();
    const texto = "PORTARIA Nº 9 - O Secretário da Fazenda, no uso de suas atribuições, resolve designar FULANO DE TAL.";
    const pub = { ...base.publicacoes[0], id: 9_999_001, edicaoId: 23036, titulo: "PORTARIA Nº 9", texto, hash: hashTexto(texto) };
    await importarEdicao(db, {
      ...base,
      edicao: { ...base.edicao, id: 23036, suplemento: true, paginas: 1 },
      publicacoes: [pub],
    });
    const edicoes = await edicoesDoBoletim(db, "2026-12-22");
    expect(edicoes).toEqual([23035, 23036]);

    await comporDia(db, "2026-12-22", edicoes, { log: () => {} });
    const [{ conteudo }] = await db.query<{ conteudo: { edicoes: { id: number }[]; secoes: { itens: { id: number }[] }[] } }>(
      "select eb.conteudo from edicoes_boletim eb join boletins b on b.id = eb.boletim_id where b.slug = 'sefaz'",
    );
    expect(conteudo.edicoes.map((e) => e.id)).toEqual([23035, 23036]);
    expect(conteudo.secoes.flatMap((s) => s.itens).map((i) => i.id)).toContain(1377866);
  });
});

