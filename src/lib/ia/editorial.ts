import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Redator } from "../boletins/compor";
import { cortarEmFrase, resumirTexto } from "../texto";
import { BETA_FALLBACK, clienteIa, MODELO_EDITORIAL, somarUso, type Uso } from "./modelos";

const EditorialSchema = z.object({
  destaques: z
    .array(
      z.object({
        id: z.number().int(),
        manchete: z.string().describe("Manchete curta, até 90 caracteres, sem ponto final"),
        texto: z.string().describe("Uma ou duas frases explicando o fato e por que importa"),
      }),
    )
    .describe("De 3 a 5 destaques do dia; menos se houver poucos itens relevantes"),
  resumos: z
    .array(z.object({ id: z.number().int(), resumo: z.string().describe("Uma ou duas linhas, até 260 caracteres") }))
    .describe("Um resumo para cada item listado"),
});

export const PROMPT_EDITORIAL = `Você é o editor de um boletim diário por e-mail sobre o Diário Oficial do Estado da Bahia (DOE-BA),
lido por servidores e gestores da Secretaria da Fazenda (SEFAZ-BA). O boletim não é oficial; o leitor sempre pode abrir o texto no DOE.

Você recebe as seções do boletim já montadas, cada item com id, caminho no índice do DOE, título, um resumo prévio e o texto.

Tarefas:
1. resumos: para cada item, escreva um resumo de uma ou duas linhas (até 260 caracteres) em português claro e direto.
   Diga o que o ato faz, quem é atingido (nomes de pessoas e empresas como no texto), valores, prazos e vigência quando houver.
   Não invente nada que não esteja no texto. Não repita o caminho do índice. Sem adjetivos de opinião.
   Em atos de pessoal, diga o movimento e o cargo; os nomes já aparecem ao lado, então cite no máximo dois.
2. destaques: escolha de 3 a 5 itens que um gestor da SEFAZ mais precisa saber hoje
   (mudanças de comando, normas tributárias, contratações grandes, fatos que mudam a rotina da Secretaria).
   Para cada um, uma manchete curta e uma ou duas frases. Se houver menos de 3 itens com relevância real, escolha menos.
   Não escolha editais de intimação nem atos de rotina (perícias, licenças) como destaque.

Use só os ids recebidos.`;

const LIMITE_TEXTO = 3000;

/** Redator do boletim editorial com o Claude (Opus), com fallback do servidor em caso de recusa. */
export function redatorClaude(uso: Uso): Redator {
  return async (boletim, secoes, textos) => {
    const partes: string[] = [];
    for (const s of secoes) {
      if (!s.itens.length || s.modo === "contagem") continue;
      partes.push(`<secao titulo="${s.titulo}">`);
      for (const i of s.itens) {
        const texto = resumirTexto(textos.get(i.id) ?? "", LIMITE_TEXTO);
        partes.push(
          `<item id="${i.id}">\ncaminho: ${i.caminho.join(" › ")}\ntitulo: ${i.titulo}\nresumo previo: ${i.resumo}` +
            (i.pessoas?.length ? `\npessoas: ${i.pessoas.slice(0, 10).join("; ")}` : "") +
            `\n\n${texto}\n</item>`,
        );
      }
      partes.push("</secao>");
    }
    if (!partes.length) return { destaques: [], resumos: new Map() };

    const resposta = await clienteIa().beta.messages.parse({
      model: MODELO_EDITORIAL,
      max_tokens: 16000,
      betas: [BETA_FALLBACK],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(EditorialSchema) },
      system: PROMPT_EDITORIAL,
      messages: [{ role: "user", content: `Boletim: ${boletim.titulo}\n\n${partes.join("\n")}` }],
    });
    somarUso(uso, resposta.usage);
    if (resposta.stop_reason === "refusal") throw new Error("Redação recusada");
    if (resposta.stop_reason === "max_tokens") throw new Error("Redação cortada por max_tokens");
    const r = resposta.parsed_output;
    if (!r) throw new Error("Resposta sem conteúdo estruturado");
    return {
      destaques: r.destaques.slice(0, 5),
      resumos: new Map(r.resumos.map((x) => [x.id, cortarEmFrase(x.resumo, 500)])),
    };
  };
}
