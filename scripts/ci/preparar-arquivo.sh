#!/usr/bin/env bash
# Põe o ramo `dados` em ./arquivo; cria o ramo órfão na primeira vez.
set -euo pipefail
url="https://x-access-token:${GITHUB_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"
if git ls-remote --exit-code --heads "$url" dados >/dev/null 2>&1; then
  git clone -q --depth 1 --branch dados --single-branch "$url" arquivo
else
  mkdir -p arquivo && cd arquivo
  git init -q -b dados
  git remote add origin "$url"
  cat > README.md <<'MD'
# Olho no Diário: arquivo de dados

Um JSON comprimido (gzip) por edição do Diário Oficial do Estado da Bahia, em `AAAA/MM/AAAA-MM-DD_idEdicao.json.gz`.

Campos: `fonte`, `versao`, `edicao` (id, data, numero, suplemento, tipo, paginas), `coletadaEm`,
`publicacoes` (id, dataId, protocolo, titulo, caminho, ordem, edicaoId, data, texto, hash) e `falhas`.

Fonte: https://dool.egba.ba.gov.br (EGBA). Projeto não oficial; o texto com validade jurídica é o publicado no DOE.
MD
  cd ..
fi
# A Vercel só lê o vercel.json do commit que recebe: sem este arquivo no ramo `dados`,
# cada coleta dispara um deploy que falha (o ramo não tem o código do site).
cat > arquivo/vercel.json <<'JSON'
{
  "git": {
    "deploymentEnabled": {
      "dados": false
    }
  }
}
JSON
