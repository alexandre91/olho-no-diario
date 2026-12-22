import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { perfilAtual } from "@/lib/sessao";
import "./globals.css";

// Todas as páginas leem o banco ou a sessão a cada pedido.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Olho no Diário", template: "%s · Olho no Diário" },
  description:
    "Boletim aberto e personalizável do Diário Oficial do Estado da Bahia: resumo diário por e-mail, alertas e API de dados. Projeto não oficial.",
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
};

export default async function Layout({ children }: { children: ReactNode }) {
  const perfil = await perfilAtual().catch(() => null);
  return (
    <html lang="pt-BR">
      <body>
        <header className="topo">
          <div className="dentro">
            <Link href="/" className="marca">
              Olho no Diário
            </Link>
            <nav aria-label="Principal">
              <Link href="/boletins">Boletins</Link>
              <Link href="/busca">Busca</Link>
              <Link href="/dados">Dados e API</Link>
              <Link href="/sobre">Sobre</Link>
              {perfil ? <Link href="/painel">Meu painel</Link> : <Link href="/entrar">Entrar</Link>}
            </nav>
          </div>
        </header>
        <main className="dentro">{children}</main>
        <footer className="rodape">
          <div className="dentro">
            Projeto pessoal e <strong>não oficial</strong>, de código aberto, sem vínculo com a SEFAZ, o Governo da Bahia ou a
            EGBA. Fonte: <a href="https://dool.egba.ba.gov.br">Diário Oficial do Estado da Bahia</a>. O texto com validade
            jurídica é sempre o publicado no DOE. Resumos feitos com apoio de IA podem conter erros.{" "}
            <Link href="/sobre">Sobre e privacidade</Link>.
          </div>
        </footer>
      </body>
    </html>
  );
}
