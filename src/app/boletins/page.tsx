import type { Metadata } from "next";
import Link from "next/link";
import { catalogo } from "@/lib/boletins/repositorio";
import { db } from "@/lib/db/conexao";

export const metadata: Metadata = { title: "Boletins" };

export default async function Boletins() {
  const lista = await catalogo(db());
  return (
    <>
      <h1>Boletins</h1>
      <p>
        Boletins prontos e os criados por usuários que entraram no catálogo. Qualquer pessoa pode{" "}
        <Link href="/boletins/novo">criar um boletim</Link> e compartilhar o link.
      </p>
      <div className="cartoes">
        {lista.map((b) => (
          <div key={b.id} className="cartao">
            <h3>
              <Link href={`/boletins/${b.slug}`}>{b.titulo}</Link>
            </h3>
            <p className="pequeno">{b.descricao}</p>
            <p className="pequeno suave">
              {b.dono_id === null ? "Boletim do projeto" : "Criado por usuário"} · {b.assinantes ?? 0} assinantes
            </p>
          </div>
        ))}
      </div>
    </>
  );
}
