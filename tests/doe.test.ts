import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { caminhoRelativo, edicoesNoArquivo, lerEdicao, listarArquivo, salvarEdicao } from "@/lib/arquivo";
import { parseIndice } from "@/lib/doe/indice";
import { hashTexto, htmlParaTexto } from "@/lib/doe/publicacao";
import type { EdicaoColetada } from "@/lib/doe/tipos";

const fixture = (nome: string) => readFileSync(path.join(__dirname, "fixtures", nome), "utf8");

describe("parseIndice", () => {
  const materias = parseIndice(fixture("indice-23035.html"));

  it("lê todas as matérias da edição de 22/12/2026", () => {
    expect(materias).toHaveLength(478);
    expect(new Set(materias.map((m) => m.id)).size).toBe(478);
  });

  it("monta o caminho de pastas e limpa o título", () => {
    expect(materias[0]).toEqual({
      id: 1377910,
      dataId: 1383821,
      protocolo: "1267708",
      titulo: "DEC NUMERADO 25045",
      caminho: ["EXECUTIVO", "DECRETOS NUMERADOS"],
      ordem: 0,
    });
  });

  it("encontra a SEFAZ nos cadernos Executivo e Licitações", () => {
    const portaria = materias.find((m) => m.id === 1377672);
    expect(portaria?.caminho).toEqual(["EXECUTIVO", "SECRETARIA DA FAZENDA", "Diretoria Administrativa", "Portarias"]);
    const gartner = materias.find((m) => m.id === 1377866);
    expect(gartner?.titulo).toBe("Seleção Direta BID 03.2026 - GARTNER");
    expect(gartner?.caminho).toEqual([
      "LICITAÇÕES",
      "DISPENSA E INEXIGIBILIDADE",
      "SECRETARIA DA FAZENDA",
      "Dispensa De Licitação",
    ]);
  });

  it("separa os quatro cadernos", () => {
    const cadernos = new Set(materias.map((m) => m.caminho[0]));
    expect([...cadernos]).toEqual(["EXECUTIVO", "LICITAÇÕES", "MUNICÍPIOS", "DIVERSOS"]);
  });

  it("lê edições antigas (05/03/2024)", () => {
    const antigas = parseIndice(fixture("indice-17618.html"));
    expect(antigas).toHaveLength(507);
    expect(antigas[0].caminho).toEqual(["EXECUTIVO", "DECRETOS NUMERADOS"]);
  });

  it("devolve lista vazia para HTML sem árvore", () => {
    expect(parseIndice("<html><body>Edição indisponível</body></html>")).toEqual([]);
  });
});

describe("htmlParaTexto", () => {
  it("converte portaria com tabela em linhas", () => {
    const texto = htmlParaTexto(fixture("materia-1377672.html"));
    const linhas = texto.split("\n");
    expect(linhas[0]).toBe("Portaria Nº 01154802 de 20 de Dezembro de 2026");
    expect(linhas).toContain("Matrícula | Nome | Data Laudo");
    expect(linhas).toContain("13276473 | ROSAMARIA BARREIROS FERNANDEZ | 09.12.2026");
    expect(texto).not.toMatch(/\s{2,}/);
  });

  it("une as quebras de linha do Word dentro do parágrafo", () => {
    const texto = htmlParaTexto(fixture("materia-1377910.html"));
    expect(texto).toContain("DECRETO Nº 25.045 DE 21 DE DEZEMBRO DE 2026");
    expect(texto).toMatch(/^Art\. 1º - Fica homologado o Decreto Municipal nº 182, .* a Zona Rural do referido Município\.$/m);
    expect(texto.split("\n").at(-1)).toBe("Secretário da Casa Civil");
  });

  it("mantém o resumo de contratação num parágrafo só", () => {
    const texto = htmlParaTexto(fixture("materia-1377866.html"));
    expect(texto.split("\n")).toHaveLength(1);
    expect(texto).toContain("Contratada: GARTNER DO BRASIL SERVIÇOS DE PESQUISA LTDA");
    expect(texto).toContain("Valor: R$ 4.243.300,00");
  });

  it("trata parágrafos dentro de células e <br>", () => {
    const html =
      "<body><p>Linha um<br>Linha dois</p><table><tr><td><p>A</p><p>B</p></td><td>C</td></tr></table></body>";
    expect(htmlParaTexto(html)).toBe("Linha um\nLinha dois\nA B | C");
  });

  it("gera hash estável", () => {
    expect(hashTexto("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("arquivo", () => {
  it("salva e lê edições em AAAA/MM/AAAA-MM-DD_id.json.gz", async () => {
    const base = await mkdtemp(path.join(tmpdir(), "olho-arquivo-"));
    try {
      const ec: EdicaoColetada = {
        fonte: "doe-ba",
        versao: 1,
        edicao: { id: 23035, data: "2026-12-22", numero: 24544, suplemento: false, tipo: "DOE", paginas: 88 },
        coletadaEm: "2026-12-22T09:00:00.000Z",
        publicacoes: [],
        falhas: [],
      };
      expect(caminhoRelativo("2026-12-22", 23035)).toBe("2026/12/2026-12-22_23035.json.gz");
      const destino = await salvarEdicao(base, ec);
      expect(await lerEdicao(destino)).toEqual(ec);
      await salvarEdicao(base, { ...ec, edicao: { ...ec.edicao, id: 9612, data: "2020-03-05" } });
      const arquivos = await listarArquivo(base);
      expect(arquivos.map((a) => path.basename(a))).toEqual(["2020-03-05_9612.json.gz", "2026-12-22_23035.json.gz"]);
      expect([...(await edicoesNoArquivo(base))].sort()).toEqual([23035, 9612]);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});
