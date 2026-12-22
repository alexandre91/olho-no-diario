import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Resend } from "resend";
import { config } from "../config";

export type Mensagem = {
  para: string;
  assunto: string;
  html: string;
  texto: string;
  cabecalhos?: Record<string, string>;
  agendarPara?: Date;
  chaveIdempotencia?: string;
  tags?: { name: string; value: string }[];
};

let resend: Resend | null = null;

/**
 * Envia pelo Resend. Sem RESEND_API_KEY (desenvolvimento), grava o e-mail em .dados-local/emails para conferência.
 */
export async function enviarEmail(m: Mensagem): Promise<{ id: string; local?: string }> {
  if (!process.env.RESEND_API_KEY) {
    const pasta = process.env.EMAILS_LOCAL_DIR ?? path.join(process.cwd(), ".dados-local", "emails");
    await mkdir(pasta, { recursive: true });
    const nome = `${new Date().toISOString().replace(/[:.]/g, "-")}_${m.para.replace(/[^a-z0-9]/gi, "_")}.html`;
    const arquivo = path.join(pasta, nome);
    const meta = `<!-- para: ${m.para}\nassunto: ${m.assunto}\nagendar: ${m.agendarPara?.toISOString() ?? "agora"}\ncabeçalhos: ${JSON.stringify(m.cabecalhos ?? {})} -->\n`;
    await writeFile(arquivo, meta + m.html, "utf8");
    return { id: `local-${nome}`, local: arquivo };
  }
  resend ??= new Resend(process.env.RESEND_API_KEY);
  const agendar = m.agendarPara && m.agendarPara.getTime() > Date.now() + 60_000 ? m.agendarPara.toISOString() : undefined;
  const { data, error } = await resend.emails.send(
    {
      from: config.remetente,
      to: m.para,
      subject: m.assunto,
      html: m.html,
      text: m.texto,
      headers: m.cabecalhos,
      replyTo: config.responderPara,
      scheduledAt: agendar,
      tags: m.tags,
    },
    m.chaveIdempotencia ? { idempotencyKey: m.chaveIdempotencia } : undefined,
  );
  if (error || !data) throw new Error(`Resend: ${error?.message ?? "sem resposta"}`);
  return { id: data.id };
}
