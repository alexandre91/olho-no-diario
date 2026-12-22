"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  apagarBoletim,
  assinar,
  boletimPorId,
  boletimPorSlug,
  cancelarAssinatura,
  moderarBoletim,
  salvarBoletim,
} from "@/lib/boletins/repositorio";
import { config } from "@/lib/config";
import { buscarPublicacoes, listarOrgaos, type PublicacaoResumo } from "@/lib/consultas";
import { hojeNaBahia, somarDias } from "@/lib/datas";
import { db } from "@/lib/db/conexao";
import { enviarEmail } from "@/lib/email/enviar";
import { emailAcesso } from "@/lib/email/modelos";
import { type Filtro, FiltroSchema, filtroVazio } from "@/lib/filtro";
import { type FiltroInterpretado, interpretarPedido } from "@/lib/ia/filtro-nl";
import { iaConfigurada } from "@/lib/ia/modelos";
import { consumirLimite } from "@/lib/limite";
import {
  apagarConta,
  consumirToken,
  criarToken,
  descadastrar,
  emailValido,
  normalizarEmail,
  obterOuCriarPerfil,
} from "@/lib/perfis";
import { encerrarSessao, iniciarSessao, perfilAtual } from "@/lib/sessao";

export type Estado = { ok: boolean; mensagem: string } | null;

async function ipAtual(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

function destinoSeguro(d: FormDataEntryValue | null): string | null {
  const s = typeof d === "string" ? d : "";
  return s.startsWith("/") && !s.startsWith("//") ? s.slice(0, 200) : null;
}

/** Inscrição e login: manda um link por e-mail. A resposta é a mesma exista ou não a conta. */
export async function pedirAcesso(_: Estado, form: FormData): Promise<Estado> {
  if (form.get("site")) return { ok: true, mensagem: "Pronto." }; // armadilha para robôs
  const email = normalizarEmail(String(form.get("email") ?? ""));
  if (!emailValido(email)) return { ok: false, mensagem: "Confira o e-mail digitado." };
  const banco = db();
  const porIp = await consumirLimite(banco, `acesso-ip:${await ipAtual()}`, 10, 3600);
  const porEmail = await consumirLimite(banco, `acesso-email:${email}`, 4, 3600);
  if (!porIp.ok || !porEmail.ok) {
    return { ok: false, mensagem: "Muitos pedidos seguidos. Tente de novo daqui a uma hora." };
  }
  const perfil = await obterOuCriarPerfil(banco, email);
  for (const slug of form.getAll("assinar").map(String).slice(0, 10)) {
    const b = await boletimPorSlug(banco, slug);
    if (b && !b.pessoal && !b.oculto) await assinar(banco, perfil.id, b.id);
  }
  const primeiraVez = !perfil.confirmado_em;
  const token = await criarToken(banco, perfil.id, primeiraVez ? "confirmacao" : "login", destinoSeguro(form.get("destino")));
  const link = `${config.siteUrl}/entrar/verificar?token=${encodeURIComponent(token)}`;
  const m = emailAcesso(link, primeiraVez);
  try {
    await enviarEmail({ para: email, assunto: m.assunto, html: m.html, texto: m.texto, tags: [{ name: "tipo", value: "acesso" }] });
  } catch (e) {
    console.error(e);
    return { ok: false, mensagem: "Não consegui enviar o e-mail agora. Tente de novo em alguns minutos." };
  }
  return {
    ok: true,
    mensagem: `Enviamos um link para ${email}. Abra o e-mail e clique em “${primeiraVez ? "Confirmar e entrar" : "Entrar"}”. Confira também a caixa de spam.`,
  };
}

/** Confirmação do link (via POST, para que antivírus de e-mail que abrem links não gastem o token). */
export async function confirmarAcesso(form: FormData): Promise<void> {
  const r = await consumirToken(db(), String(form.get("token") ?? ""));
  if (!r) redirect("/entrar?expirado=1");
  await iniciarSessao(r.perfil.id);
  redirect(r.destino ?? "/painel?bemvindo=1");
}

export async function sair(): Promise<void> {
  await encerrarSessao();
  redirect("/");
}

async function exigirPerfil() {
  const p = await perfilAtual();
  if (!p) redirect("/entrar");
  return p;
}

export async function alternarAssinatura(form: FormData): Promise<void> {
  const perfil = await exigirPerfil();
  const id = Number(form.get("boletim_id"));
  const b = Number.isInteger(id) ? await boletimPorId(db(), id) : null;
  if (!b || (b.pessoal && b.dono_id !== perfil.id)) return;
  if (form.get("acao") === "assinar") await assinar(db(), perfil.id, b.id);
  else await cancelarAssinatura(db(), perfil.id, b.id);
  revalidatePath("/painel");
  revalidatePath(`/boletins/${b.slug}`);
}

export async function interpretar(pedido: string): Promise<{ ok: true; r: FiltroInterpretado } | { ok: false; erro: string }> {
  const perfil = await exigirPerfil();
  if (!iaConfigurada()) return { ok: false, erro: "A interpretação por IA não está configurada. Preencha os campos à mão." };
  const texto = pedido.trim();
  if (texto.length < 3) return { ok: false, erro: "Descreva o que você quer acompanhar." };
  const lim = await consumirLimite(db(), `interpretar:${perfil.id}`, 40, 86400);
  if (!lim.ok) return { ok: false, erro: "Limite diário de interpretações atingido. Preencha os campos à mão." };
  try {
    const orgaos = (await listarOrgaos(db(), 180)).map((o) => o.orgao);
    return { ok: true, r: await interpretarPedido(texto, orgaos) };
  } catch (e) {
    console.error(e);
    return { ok: false, erro: "Não consegui interpretar agora. Preencha os campos à mão ou tente de novo." };
  }
}

export async function previa(
  filtroBruto: unknown,
): Promise<{ ok: true; total: number; itens: PublicacaoResumo[]; de: string } | { ok: false; erro: string }> {
  await exigirPerfil();
  const r = FiltroSchema.safeParse(filtroBruto);
  if (!r.success) return { ok: false, erro: "Filtro inválido." };
  if (filtroVazio(r.data)) return { ok: false, erro: "Preencha ao menos um critério." };
  const de = somarDias(hojeNaBahia(), -30);
  const busca = await buscarPublicacoes(db(), { filtro: r.data, de, porPagina: 10 });
  return { ok: true, total: busca.total, itens: busca.itens, de };
}

export async function salvar(dados: {
  id?: number;
  titulo: string;
  descricao: string;
  pessoal: boolean;
  secoes: { id: string; titulo: string; descricao?: string; filtro: Filtro; modo?: string }[];
}): Promise<{ ok: false; erro: string } | { ok: true; slug: string }> {
  const perfil = await exigirPerfil();
  try {
    for (const s of dados.secoes) {
      if (filtroVazio(FiltroSchema.parse(s.filtro))) return { ok: false, erro: `A seção “${s.titulo}” está sem critérios.` };
    }
    const b = await salvarBoletim(db(), { ...dados, donoId: perfil.id });
    revalidatePath("/painel");
    return { ok: true, slug: b.slug };
  } catch (e) {
    console.error(e);
    return { ok: false, erro: "Não foi possível salvar. Confira os campos." };
  }
}

export async function apagar(form: FormData): Promise<void> {
  const perfil = await exigirPerfil();
  await apagarBoletim(db(), Number(form.get("boletim_id")), perfil.id);
  revalidatePath("/painel");
  redirect("/painel");
}

export async function apagarMinhaConta(form: FormData): Promise<void> {
  const perfil = await exigirPerfil();
  if (form.get("confirmacao") !== "APAGAR") redirect("/painel?conta=confirme");
  await apagarConta(db(), perfil.id);
  await encerrarSessao();
  redirect("/?conta=apagada");
}

export async function moderar(form: FormData): Promise<void> {
  const perfil = await exigirPerfil();
  if (!perfil.admin) return;
  const campo = String(form.get("campo"));
  const valor = form.get("valor") === "1";
  await moderarBoletim(db(), Number(form.get("boletim_id")), campo === "oculto" ? { oculto: valor } : { destaque: valor });
  revalidatePath("/admin");
  revalidatePath("/boletins");
}

export async function descadastrarAcao(form: FormData): Promise<void> {
  const p = await descadastrar(db(), String(form.get("t") ?? ""));
  redirect(p ? "/descadastro?feito=1" : "/descadastro?invalido=1");
}
