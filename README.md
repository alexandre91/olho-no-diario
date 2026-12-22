# Olho no Diário: arquivo de dados

Um JSON comprimido (gzip) por edição do Diário Oficial do Estado da Bahia, em `AAAA/MM/AAAA-MM-DD_idEdicao.json.gz`.

Campos: `fonte`, `versao`, `edicao` (id, data, numero, suplemento, tipo, paginas), `coletadaEm`,
`publicacoes` (id, dataId, protocolo, titulo, caminho, ordem, edicaoId, data, texto, hash) e `falhas`.

Fonte: https://dool.egba.ba.gov.br (EGBA). Projeto não oficial; o texto com validade jurídica é o publicado no DOE.
