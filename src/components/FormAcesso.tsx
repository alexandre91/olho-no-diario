"use client";

import { useActionState } from "react";
import { type Estado, pedirAcesso } from "@/app/acoes";

export function FormAcesso({
  botao = "Receber o link",
  destino,
  boletins = [],
}: {
  botao?: string;
  destino?: string;
  boletins?: { slug: string; titulo: string; marcado?: boolean }[];
}) {
  const [estado, acao, pendente] = useActionState<Estado, FormData>(pedirAcesso, null);
  if (estado?.ok) return <p className="sucesso">{estado.mensagem}</p>;
  return (
    <form action={acao}>
      {estado && !estado.ok && <p className="erro">{estado.mensagem}</p>}
      {destino && <input type="hidden" name="destino" value={destino} />}
      <input type="text" name="site" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ display: "none" }} />
      {boletins.length > 0 && (
        <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
          <legend className="pequeno suave">Quero receber:</legend>
          {boletins.map((b) => (
            <label key={b.slug} style={{ fontWeight: 400, margin: "6px 0" }}>
              <input type="checkbox" name="assinar" value={b.slug} defaultChecked={b.marcado} /> {b.titulo}
            </label>
          ))}
        </fieldset>
      )}
      <div className="linha">
        <input type="email" name="email" required placeholder="seu@email.com" aria-label="E-mail" autoComplete="email" />
        <button type="submit" disabled={pendente}>
          {pendente ? "Enviando…" : botao}
        </button>
      </div>
      <p className="pequeno suave" style={{ marginTop: 8 }}>
        Sem senha: você recebe um link de acesso por e-mail. Dá para sair com um clique a qualquer momento.
      </p>
    </form>
  );
}
