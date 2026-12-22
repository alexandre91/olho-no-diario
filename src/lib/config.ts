/** Configuração lida do ambiente, com padrões para desenvolvimento local. */
export const config = {
  get siteUrl() {
    return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get remetente() {
    return process.env.EMAIL_REMETENTE ?? "Olho no Diário <boletim@olhonodiario.com.br>";
  },
  get responderPara() {
    return process.env.EMAIL_RESPONDER_PARA || undefined;
  },
  get admins() {
    return (process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  get segredoSessao() {
    const s = process.env.SEGREDO_SESSAO;
    if (s && s.length >= 32) return s;
    if (process.env.NODE_ENV === "production") throw new Error("SEGREDO_SESSAO ausente ou curto (mínimo 32 caracteres)");
    return "desenvolvimento-local-nao-usar-em-producao-000000";
  },
  get retencaoDias() {
    return Number(process.env.RETENCAO_DIAS ?? 120);
  },
  /** Hora local (Bahia) da entrega do e-mail diário. */
  get horaEnvio() {
    return Number(process.env.HORA_ENVIO ?? 7);
  },
};
