import type { Metadata } from "next";
import { LISTA_CATEGORIAS } from "@/lib/categorias";
import { LIMITE_POR_MINUTO } from "@/lib/api";

export const metadata: Metadata = { title: "Dados abertos e API" };

const REPO = process.env.REPOSITORIO_URL ?? "https://github.com/alexandre91/olho-no-diario";

export default function Dados() {
  return (
    <>
      <h1>Dados abertos e API</h1>
      <p>
        O Olho no Diário coleta diariamente o índice e o texto de todas as publicações do Diário Oficial do Estado da Bahia
        (versão HTML de acesso sem cadastro) e os disponibiliza em três formas. A fonte é a EGBA; o texto com validade
        jurídica é sempre o do DOE.
      </p>

      <h2>1. API REST</h2>
      <p>
        Leitura aberta, sem chave, em JSON, com CORS liberado. Limite de {LIMITE_POR_MINUTO} requisições por minuto por IP.
      </p>
      <table className="tabela">
        <tbody>
          <tr>
            <td><code>GET /api/v1/edicoes?de=AAAA-MM-DD&amp;ate=AAAA-MM-DD&amp;limite=30</code></td>
            <td>Edições publicadas</td>
          </tr>
          <tr>
            <td><code>GET /api/v1/edicoes/{"{id}"}</code></td>
            <td>Uma edição, com o índice de publicações</td>
          </tr>
          <tr>
            <td><code>GET /api/v1/publicacoes?q=&amp;de=&amp;ate=&amp;caderno=&amp;orgao=&amp;categoria=&amp;sefaz=1&amp;escalao=2&amp;pagina=1&amp;por_pagina=20</code></td>
            <td>Busca (texto completo, sem acento; aspas para frase exata)</td>
          </tr>
          <tr>
            <td><code>GET /api/v1/publicacoes/{"{id}"}</code></td>
            <td>Publicação com texto integral, classificação, pessoas e empresas citadas</td>
          </tr>
        </tbody>
      </table>
      <p className="pequeno">
        Exemplo: <a href="/api/v1/publicacoes?q=nomear&amp;categoria=pessoal.nomeacao&amp;escalao=2">/api/v1/publicacoes?q=nomear&amp;categoria=pessoal.nomeacao&amp;escalao=2</a>
      </p>
      <p className="pequeno suave">Categorias: {LISTA_CATEGORIAS.join(", ")}.</p>
      <p className="pequeno suave">
        A base de busca guarda os meses mais recentes; o histórico completo está no arquivo abaixo.
      </p>

      <h2>2. Arquivo completo</h2>
      <p>
        Um arquivo JSON comprimido por edição, desde 1º/01/2026, no ramo <code>dados</code> do{" "}
        <a href={`${REPO}/tree/dados`}>repositório no GitHub</a>, em <code>AAAA/MM/AAAA-MM-DD_idEdicao.json.gz</code>. Cada arquivo
        traz a edição, a data da coleta e as publicações com id, caminho no índice, título, texto e hash.
      </p>

      <h2>3. Código</h2>
      <p>
        O coletor, a triagem e o site são de <a href={REPO}>código aberto</a>. Dá para rodar uma cópia própria com outro Postgres.
      </p>
    </>
  );
}
