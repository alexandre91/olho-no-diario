import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { VisaoConteudo } from "@/components/ConteudoBoletim";
import { boletimPorSlug, edicaoDoBoletim } from "@/lib/boletins/repositorio";
import { dataPorExtenso } from "@/lib/datas";
import { db } from "@/lib/db/conexao";

type Props = { params: Promise<{ slug: string; data: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, data } = await params;
  return { title: `${slug} · ${data}`, robots: { index: false } };
}

export default async function EdicaoBoletim({ params }: Props) {
  const { slug, data } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) notFound();
  const b = await boletimPorSlug(db(), slug);
  if (!b || b.oculto) notFound();
  const c = await edicaoDoBoletim(db(), b.id, data);
  if (!c) notFound();
  return (
    <>
      <p className="pequeno">
        <Link href={`/boletins/${b.slug}`}>← {b.titulo}</Link>
      </p>
      <h1>
        {b.titulo}: {dataPorExtenso(data)}
      </h1>
      <VisaoConteudo c={c} />
    </>
  );
}
