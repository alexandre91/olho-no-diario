import { formatarValor, numeroEdicao, resumoUtil } from "../apresentacao";
import type { ConteudoBoletim, ItemBoletim, SecaoComposta } from "../boletins/tipos";
import { config } from "../config";
import { dataCurta, dataPorExtenso } from "../datas";
import { escaparHtml as h } from "../texto";

const COR = {
  texto: "#1f2937",
  suave: "#6b7280",
  link: "#0b5cad",
  faixa: "#0f2e4c",
  caixa: "#f3f6fa",
  borda: "#e5e7eb",
};
const FONTE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MAX_ITENS_EMAIL = 25;
const MAX_NOMES_EMAIL = 15;

function moldura(titulo: string, preview: string, corpo: string, rodape: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(titulo)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${h(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;font-family:${FONTE};color:${COR.texto};font-size:15px;line-height:1.5">
<tr><td style="background:${COR.faixa};color:#ffffff;padding:18px 24px">
<div style="font-size:20px;font-weight:700;letter-spacing:.2px">Olho no Diário</div>
<div style="font-size:13px;opacity:.85">${h(titulo)}</div>
</td></tr>
<tr><td style="padding:8px 24px 24px">${corpo}</td></tr>
<tr><td style="padding:16px 24px 32px;border-top:1px solid ${COR.borda};color:${COR.suave};font-size:12px;line-height:1.5">${rodape}</td></tr>
</table></td></tr></table></body></html>`;
}

const AVISO_NAO_OFICIAL =
  "Projeto pessoal e não oficial, sem vínculo com a SEFAZ, o Governo da Bahia ou a EGBA. Resumos feitos com apoio de IA podem conter erros: " +
  "o texto válido é sempre o publicado no Diário Oficial do Estado da Bahia.";

/** E-mail com o link de acesso (confirmação de inscrição ou login). */
export function emailAcesso(link: string, primeiraVez: boolean) {
  const titulo = primeiraVez ? "Confirme seu e-mail" : "Seu link de acesso";
  const acao = primeiraVez ? "Confirmar e entrar" : "Entrar";
  const explicacao = primeiraVez
    ? "Recebemos um pedido de inscrição com este e-mail no Olho no Diário, boletim aberto do Diário Oficial do Estado da Bahia. Confirme para começar a receber."
    : "Use o botão abaixo para entrar no Olho no Diário.";
  const validade = primeiraVez ? "O link vale por 7 dias." : "O link vale por 1 hora e só pode ser usado uma vez.";
  const corpo = `<p style="margin:20px 0 12px">${h(explicacao)}</p>
<p style="margin:24px 0"><a href="${h(link)}" style="background:${COR.link};color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block">${acao}</a></p>
<p style="margin:0 0 8px;color:${COR.suave};font-size:13px">${validade} Se não foi você, ignore esta mensagem: sem confirmação, nada é enviado.</p>
<p style="margin:0;color:${COR.suave};font-size:12px;word-break:break-all">${h(link)}</p>`;
  return {
    assunto: primeiraVez ? "Confirme sua inscrição no Olho no Diário" : "Seu link para entrar no Olho no Diário",
    html: moldura(titulo, explicacao, corpo, h(AVISO_NAO_OFICIAL)),
    texto: `${explicacao}\n\n${acao}: ${link}\n\n${validade}\n\n${AVISO_NAO_OFICIAL}`,
  };
}

function meta(i: ItemBoletim): string {
  const partes = [i.orgao && i.orgao !== "GOVERNADOR" ? i.orgao : i.orgao === "GOVERNADOR" ? "Governador" : null];
  if (i.valor) partes.push(formatarValor(i.valor));
  return partes.filter(Boolean).join(" · ");
}

function nomes(i: ItemBoletim, max: number): string {
  if (!i.pessoas?.length) return "";
  const lista = i.pessoas.slice(0, max).join("; ");
  const resto = Math.max(i.total_pessoas ?? i.pessoas.length, i.pessoas.length) - Math.min(i.pessoas.length, max);
  return resto > 0 ? `${lista} e mais ${resto}` : lista;
}

function itemHtml(i: ItemBoletim, comNomes: boolean): string {
  const m = meta(i);
  const n = comNomes ? nomes(i, MAX_NOMES_EMAIL) : "";
  const resumo = resumoUtil(i);
  const integra = `<a href="${h(i.url)}" style="color:${COR.link}">Íntegra no DOE</a>`;
  return `<p style="margin:0 0 16px"><a href="${h(i.url)}" style="font-weight:600;color:${COR.link};text-decoration:none">${h(i.titulo)}</a>${resumo ? `<br>
<span>${h(resumo)}</span>` : ""}${n ? `<br><span style="font-size:14px"><b>Nomes:</b> ${h(n)}</span>` : ""}<br><span style="color:${COR.suave};font-size:13px">${m ? `${h(m)} · ` : ""}${integra}</span></p>`;
}

function itemTexto(i: ItemBoletim, comNomes: boolean): string {
  const resumo = resumoUtil(i);
  const n = comNomes ? nomes(i, MAX_NOMES_EMAIL) : "";
  return `- ${i.titulo}${resumo ? `\n  ${resumo}` : ""}${n ? `\n  Nomes: ${n}` : ""}\n  Íntegra no DOE: ${i.url}`;
}

type EdicaoDoe = ConteudoBoletim["edicoes"][number];

function rotuloEdicao(e: EdicaoDoe): string {
  return `nº ${numeroEdicao(e.numero)}${e.suplemento ? " (suplemento)" : ""}, de ${dataCurta(e.data).slice(0, 5)}`;
}

function secaoHtml(s: SecaoComposta, urlWeb: string): string {
  if (!s.total) return "";
  const cab = `<h3 style="margin:26px 0 10px;font-size:16px;border-bottom:2px solid ${COR.borda};padding-bottom:4px">${h(s.titulo)} <span style="color:${COR.suave};font-weight:400">(${s.total})</span></h3>`;
  const mais =
    s.total > MAX_ITENS_EMAIL || s.itens.length < s.total
      ? `<p style="margin:0 0 12px"><a href="${h(urlWeb)}#${s.id}" style="color:${COR.link}">Ver as ${s.total} no site →</a></p>`
      : "";
  if (s.modo === "contagem") {
    const lista = (s.contagem ?? []).map((c) => `${h(c.rotulo)} (${c.n})`).join(", ");
    return `${cab}<p style="margin:0 0 12px">${s.total} ${s.total === 1 ? "publicação" : "publicações"}: ${lista}. <a href="${h(urlWeb)}#${s.id}" style="color:${COR.link}">Ver lista</a></p>`;
  }
  if (s.modo === "pessoal" && s.grupos) {
    let restantes = MAX_ITENS_EMAIL;
    const grupos = s.grupos
      .map((g) => {
        const itens = g.itens.slice(0, Math.max(restantes, 0));
        restantes -= itens.length;
        if (!itens.length) return "";
        return `<h4 style="margin:14px 0 8px;font-size:14px;color:${COR.suave};text-transform:uppercase;letter-spacing:.4px">${h(g.rotulo)} (${g.itens.length})</h4>${itens.map((i) => itemHtml(i, true)).join("")}`;
      })
      .join("");
    return cab + grupos + mais;
  }
  return cab + s.itens.slice(0, MAX_ITENS_EMAIL).map((i) => itemHtml(i, false)).join("") + mais;
}

export function urlEdicaoBoletim(slug: string, data: string): string {
  return `${config.siteUrl}/boletins/${slug}/${data}`;
}

function boletimHtml(c: ConteudoBoletim, comTitulo: boolean): string {
  const urlWeb = urlEdicaoBoletim(c.boletim.slug, c.data);
  const titulo = comTitulo
    ? `<h2 style="margin:28px 0 4px;font-size:19px;color:${COR.faixa}">${h(c.boletim.titulo)}</h2>`
    : "";
  if (!c.total_itens) {
    return `${titulo}<p style="margin:8px 0 16px;color:${COR.suave}">Nada para este boletim nas edições de hoje.</p>`;
  }
  const destaques = c.destaques.length
    ? `<div style="background:${COR.caixa};border-radius:8px;padding:14px 18px;margin:16px 0 8px">
<div style="font-size:12px;font-weight:700;color:${COR.suave};text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Destaques</div>
${c.destaques
  .map(
    (d) =>
      `<p style="margin:0 0 10px"><a href="${h(d.url)}" style="font-weight:700;color:${COR.texto};text-decoration:none">${h(d.manchete)}</a><br><span>${h(d.texto)}</span></p>`,
  )
  .join("")}</div>`
    : "";
  return titulo + destaques + c.secoes.map((s) => secaoHtml(s, urlWeb)).join("");
}

function boletimTexto(c: ConteudoBoletim): string {
  const linhas: string[] = [`== ${c.boletim.titulo} ==`];
  if (!c.total_itens) linhas.push("Nada para este boletim nas edições de hoje.");
  if (c.destaques.length) {
    linhas.push("", "DESTAQUES");
    for (const d of c.destaques) linhas.push(`* ${d.manchete}: ${d.texto}\n  ${d.url}`);
  }
  for (const s of c.secoes) {
    if (!s.total) continue;
    linhas.push("", `${s.titulo.toUpperCase()} (${s.total})`);
    if (s.modo === "contagem") {
      linhas.push((s.contagem ?? []).map((x) => `${x.rotulo} (${x.n})`).join(", "));
      continue;
    }
    for (const i of s.itens.slice(0, MAX_ITENS_EMAIL)) linhas.push(itemTexto(i, s.modo === "pessoal"));
    if (s.total > MAX_ITENS_EMAIL) linhas.push(`  … e mais ${s.total - MAX_ITENS_EMAIL}: ${urlEdicaoBoletim(c.boletim.slug, c.data)}`);
  }
  return linhas.join("\n");
}

export function emailDiario(opcoes: {
  data: string;
  conteudos: ConteudoBoletim[];
  alertas: ConteudoBoletim[];
  tokenDescadastro: string;
}) {
  const { data, conteudos, alertas } = opcoes;
  const todos = [...alertas, ...conteudos];
  const edicoes = new Map(todos.flatMap((c) => c.edicoes).map((e) => [e.id, e]));
  const listaEdicoes = [...edicoes.values()].sort((a, b) => a.data.localeCompare(b.data) || a.id - b.id);
  const descEdicoes = listaEdicoes.map(rotuloEdicao).join(", ");
  const primeiro = todos.flatMap((c) => c.destaques)[0];
  const totalItens = todos.reduce((n, c) => n + c.total_itens, 0);
  const assunto = primeiro
    ? `${dataCurta(data).slice(0, 5)} · ${primeiro.manchete}`.slice(0, 120)
    : `${dataCurta(data).slice(0, 5)} · ${totalItens} ${totalItens === 1 ? "publicação" : "publicações"} no seu boletim`;
  const titulo = `${dataPorExtenso(data)} · DOE ${descEdicoes}`;
  const urlDescadastro = `${config.siteUrl}/descadastro?t=${encodeURIComponent(opcoes.tokenDescadastro)}`;
  const urlUmClique = `${config.siteUrl}/api/descadastro?t=${encodeURIComponent(opcoes.tokenDescadastro)}`;
  const urlPainel = `${config.siteUrl}/painel`;

  const multiplos = todos.length > 1;
  const blocoAlertas = alertas.length
    ? `<h2 style="margin:24px 0 4px;font-size:19px;color:${COR.faixa}">Seus alertas</h2>${alertas
        .map((a) => {
          const itens = a.secoes.flatMap((s) => s.itens);
          return `<h3 style="margin:18px 0 8px;font-size:16px">${h(a.boletim.titulo)} <span style="color:${COR.suave};font-weight:400">(${a.total_itens})</span></h3>${itens
            .slice(0, MAX_ITENS_EMAIL)
            .map((i) => itemHtml(i, true))
            .join("")}`;
        })
        .join("")}`
    : "";
  const blocoDoe = listaEdicoes.length
    ? `<p style="margin:18px 0 6px;padding:10px 14px;background:${COR.caixa};border-radius:6px;font-size:14px"><b>DOE completo:</b> ${listaEdicoes
        .map((e) => `<a href="${h(e.url)}" style="color:${COR.link}">${h(rotuloEdicao(e))}</a>`)
        .join(" · ")}</p>`
    : "";
  const corpo = blocoDoe + blocoAlertas + conteudos.map((c) => boletimHtml(c, multiplos)).join("");
  const rodape = `${h(AVISO_NAO_OFICIAL)}<br><br>
Você recebe este e-mail porque se inscreveu no Olho no Diário.
<a href="${h(urlPainel)}" style="color:${COR.suave}">Gerenciar boletins e alertas</a> ·
<a href="${h(urlDescadastro)}" style="color:${COR.suave}">Descadastrar</a>`;

  const texto = [
    `Olho no Diário — ${titulo}`,
    listaEdicoes.map((e) => `DOE completo ${rotuloEdicao(e)}: ${e.url}`).join("\n"),
    ...alertas.map((a) =>
      [`== Alerta: ${a.boletim.titulo} ==`, ...a.secoes.flatMap((s) => s.itens.map((i) => itemTexto(i, true)))].join("\n"),
    ),
    ...conteudos.map(boletimTexto),
    "",
    "--",
    AVISO_NAO_OFICIAL,
    `Gerenciar: ${urlPainel}`,
    `Descadastrar: ${urlDescadastro}`,
  ].join("\n\n");

  return {
    assunto,
    html: moldura(titulo, primeiro ? `${primeiro.manchete}. ${primeiro.texto}` : titulo, corpo, rodape),
    texto,
    cabecalhos: {
      "List-Unsubscribe": `<${urlUmClique}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
