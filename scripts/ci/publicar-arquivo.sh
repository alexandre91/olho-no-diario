#!/usr/bin/env bash
# Publica no ramo `dados` os arquivos novos de ./arquivo (checkout desse ramo feito pelo workflow).
set -euo pipefail
cd arquivo
git config user.name "olho-no-diario[bot]"
git config user.email "olho-no-diario@users.noreply.github.com"
git add -A
if git diff --cached --quiet; then
  echo "Arquivo sem novidades."
  exit 0
fi
git commit -q -m "${1:-Coleta} ($(git diff --cached --name-only | wc -l | tr -d ' ') arquivos)"
for tentativa in 1 2 3; do
  if git push -q origin HEAD:dados; then exit 0; fi
  git pull -q --rebase origin dados
done
exit 1
