# Olho no Diário

Boletim aberto e personalizável do **Diário Oficial do Estado da Bahia** (DOE-BA). Ele faz quatro coisas:

- **Coleta** diariamente o índice e o texto de todas as publicações do DOE, a partir da versão HTML pública da EGBA.
- **Classifica** cada publicação com IA (Claude Haiku), por tipo de ato, relevância, pessoas, empresas, valores e menção à SEFAZ.
- **Monta boletins**. O primeiro é o *Boletim SEFAZ*, redigido com Claude Opus. Qualquer pessoa pode criar e compartilhar o seu ou pedir alertas pelo nome, pela unidade ou pelo tipo de ato.
- **Entrega** os boletins por e-mail nos dias úteis às 7h e abre os dados numa API e num arquivo completo.

> Projeto pessoal, **não oficial**. Não tem vínculo com a SEFAZ, com o Governo da Bahia nem com a EGBA. O texto com validade jurídica é sempre o publicado no DOE.

Especificação completa: [docs/especificacao.md](docs/especificacao.md).

## Como funciona

```
GitHub Actions (5h e 6h)                      Vercel (site e API)
┌──────────────────────────────────────┐      ┌───────────────────────────┐
│ coleta DOE ─► arquivo (ramo `dados`) │      │ inscrição, painel, alertas│
│          └─► Postgres (Supabase)  ◄──┼──────┤ boletins, busca, /api/v1  │
│ triagem (Haiku) ─► composição (Opus) │      └───────────────────────────┘
│ ─► e-mails agendados p/ 7h (Resend)  │
└──────────────────────────────────────┘
```

- `src/lib/doe`: cliente do DOE. Inclui o certificado intermediário que o servidor da EGBA deixa de enviar.
- `src/lib/db`: Postgres (postgres.js em produção, PGlite nos testes), migrações e importação.
- `src/lib/ia`: triagem, redação do boletim e tradução de pedidos em texto livre para filtros. A classificação por regras cobre a ausência ou a falha da IA.
- `src/lib/boletins`: seções, filtros, composição e repositório.
- `src/lib/pipeline.ts`: rotina diária (coletar → triar → compor → enviar → retenção).
- `src/app`: site (Next.js App Router) e API pública `/api/v1`.
- `scripts/`: linha de comando (`coletar`, `importar`, `migrar`, `triar`, `diario`).

## Rodar localmente

Requer Node 20 ou superior e um Postgres. Pode ser o do Supabase, um Postgres local ou o PGlite com `@electric-sql/pglite-socket`.

```bash
npm install
cp .env.example .env.local      # preencha DATABASE_URL; o resto é opcional
npm run migrar
npm run coletar -- --data 2026-12-22          # baixa a edição (cerca de 4 min) e importa
npm run diario -- --sem-coleta --agora        # tria, compõe e "envia"
npm run dev                                   # http://localhost:3000
```

- **Sem `RESEND_API_KEY`:** os e-mails são gravados em `.dados-local/emails/`.
- **Sem `ANTHROPIC_API_KEY`:** a triagem usa regras e os boletins saem sem resumos de IA.
- **Testes:** `npm test` (PGlite em memória, sem rede) e `npm run typecheck`.

## Colocar no ar

Os quatro serviços têm plano gratuito suficiente para começar. Chaves e senhas vão só nos cofres de segredos de cada serviço, nunca no código.

1. **Supabase.** Crie um projeto na região São Paulo. Em *Connect*, copie a string do **Transaction pooler** (porta 6543): ela é o `DATABASE_URL`. As tabelas são criadas na primeira execução da rotina (`npm run migrar`).
2. **Resend.** Adicione o domínio de envio (ex.: `olhonodiario.com.br`) e crie no DNS os registros que o Resend mostrar (SPF, DKIM e, recomendado, DMARC). Gere uma API key só com permissão de envio.
3. **Anthropic.** No Claude Console, crie uma API key para o projeto e defina um limite de gasto mensal.
4. **Vercel.** Importe este repositório. Escolha a região `gru1` e configure as variáveis:
   `DATABASE_URL`, `SEGREDO_SESSAO` (32+ caracteres aleatórios), `SITE_URL`, `EMAIL_REMETENTE`, `EMAIL_RESPONDER_PARA`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY`, `ADMIN_EMAILS`, `RETENCAO_DIAS`. Depois aponte o domínio para a Vercel.
5. **GitHub.** Em *Settings › Secrets and variables › Actions*:
   - Secrets: `DATABASE_URL`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY`.
   - Variables: `SITE_URL`, `EMAIL_REMETENTE`, `EMAIL_RESPONDER_PARA`, `RETENCAO_DIAS` e, por último, `ROTINA_ATIVA=true`, que liga a rotina agendada. Variáveis aparecem no log público do Actions: não ponha e-mails pessoais nelas (`ADMIN_EMAILS` fica só na Vercel).
6. **Primeiro teste.** Em *Actions › Rotina diária › Run workflow*, informe seu e-mail em "Enviar só para este e-mail" e marque "Enviar já". Para refazer o boletim do dia (por exemplo, depois de ligar a IA) e recebê-lo de novo, marque também "Refazer triagem e boletim" e "Enviar de novo".
7. **Histórico (opcional).** Em *Actions › Carga histórica*, rode a partir do mês desejado. Em "Importar no banco a partir de", informe a data de 120 dias atrás.

### Coleta a partir do Brasil

O servidor do DOE recusa conexões de fora do Brasil, e o GitHub Actions roda nos EUA. Por isso, nos workflows, os pedidos ao DOE passam pelo endpoint `/api/interno/doe` do próprio site, que roda na Vercel em São Paulo (`vercel.json`). Ele só busca endereços do DOE e só atende a rotina deste repositório, identificada pelo token OIDC do GitHub; não há segredo a configurar. Num fork, o retransmissor aceita o repositório de onde a Vercel fez o deploy (ou o definido em `DOE_RELAY_REPOSITORIO`). Rodando do Brasil, a coleta vai direto.

### Primeira versão sem domínio próprio

Dá para pôr no ar sem comprar domínio, com uma limitação no e-mail:

- **Site:** use o endereço gratuito da Vercel (ex.: `https://olho-no-diario.vercel.app`) como `SITE_URL`.
- **E-mail:** sem domínio verificado, o Resend só aceita o remetente de teste `Olho no Diário <onboarding@resend.dev>` (`EMAIL_REMETENTE`) e só entrega para o e-mail dono da conta Resend. Isso vale também para o link de acesso do site: só esse e-mail consegue entrar e assinar.
- **Abrir para outras pessoas:** registre um domínio, verifique-o no Resend (passo 2) e troque `EMAIL_REMETENTE` e `SITE_URL`. Não é preciso mudar código.

### Custos e limites

- **Banco:** cada edição ocupa cerca de 4 MB no Postgres com os índices de busca. Com `RETENCAO_DIAS=120`, cabe nos 500 MB do Supabase grátis. O arquivo completo fica no ramo `dados`, sem limite de retenção.
- **IA:** a triagem diária de cerca de 500 publicações com Haiku e a redação com Opus custam alguns centavos de dólar por dia.
- **E-mail:** o Resend grátis envia 100 e-mails por dia e 3.000 por mês. Acima disso, há o plano pago.

## Dados abertos

- **API:** `GET /api/v1/edicoes`, `/api/v1/edicoes/{id}`, `/api/v1/publicacoes?q=&de=&ate=&orgao=&categoria=&sefaz=1&escalao=2` e `/api/v1/publicacoes/{id}`. É JSON com CORS aberto e limite de 60 requisições por minuto por IP. A documentação está em `/dados` no site.
- **Arquivo:** ramo [`dados`](../../tree/dados), um `AAAA/MM/AAAA-MM-DD_idEdicao.json.gz` por edição, desde 21/12/2026, quando o boletim entrou no ar.

## Licença

Código sob a licença MIT ([LICENSE](LICENSE)). As publicações do DOE são atos oficiais e de domínio público (Lei 9.610/98, art. 8º, IV).
