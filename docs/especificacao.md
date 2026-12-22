# Olho no Diário — especificação

Boletim por e-mail, aberto e personalizável, a partir do Diário Oficial do Estado da Bahia (DOE-BA), com base de dados pública.

Projeto pessoal de Marcus Alexandre, com código aberto. **Não é canal oficial** da SEFAZ, do Governo da Bahia nem da EGBA. A fonte é o DOE publicado pela EGBA em `dool.egba.ba.gov.br`, e o texto com validade jurídica é sempre o do DOE.

Decisões fechadas com o titular em 22/12/2026 (sessão de perguntas). As marcadas como *padrão adotado* foram decididas na implementação, sem pergunta, e podem ser revistas.

## 1. Fonte de dados (verificada em 22/12/2026)

Endereços públicos, sem login (versão "HTML Acesso sem Cadastro"):

| O quê | Endereço |
|---|---|
| Edições de uma data (principal, suplemento, extra) | `GET /apifront/portal/edicoes/edicoes_from_data/AAAA-MM-DD.json` |
| Última edição | `GET /apifront/portal/edicoes/edicoes_from_data.json` |
| Últimas edições | `GET /apifront/portal/edicoes/ultimas_edicoes.json` |
| Índice da edição: árvore caderno › órgão › unidade › tipo › matéria | `GET /html/{id_edicao}.html` |
| Texto de uma publicação (HTML) | `GET /apifront/portal/edicoes/publicacoes_ver_conteudo/{id_materia}` |

- Cada matéria no índice traz `identificador` (= `data-materia-id`), `data-id`, `data-protocolo` e o título.
- O índice fica pronto na noite anterior ou de madrugada (o de 22/12 saiu às 21h38 de 21/12).
- O histórico responde desde, pelo menos, 2020.
- O servidor manda a cadeia TLS incompleta, então o coletor embute o certificado intermediário.
- O servidor recusa conexões de fora do Brasil (testado em 22/12/2026: de um runner do GitHub nos EUA, nem o TCP 443 responde). Ver "Coleta a partir do Brasil" em 2.4.
- Coleta educada: até 2 requisições por segundo e User-Agent que identifica o projeto.

## 2. Escopo e decisões

| Tema | Decisão |
|---|---|
| Vínculo | Projeto pessoal, código aberto, rodapé "não oficial" com a fonte |
| Hospedagem | Gerenciado: GitHub Actions (coleta e envio agendados), Supabase (Postgres), Vercel (site e API) |
| Domínio e remetente | `olhonodiario.com.br`, com envio por serviço transacional (Resend) com SPF/DKIM |
| IA | Claude Haiku 5.5 faz a triagem de todas as publicações (classificação, entidades, resumo curto); Claude Opus 5.5 redige o boletim editorial (destaques e resumos das selecionadas) |
| Histórico | Desde a entrada no ar (edições de 21/12/2026 em diante). A carga desde 01/01/2026 foi dispensada pelo titular em 22/12/2026; o fluxo `carga-historica.yml` continua disponível. O arquivo aberto, um JSON por edição, fica num ramo `dados` do repositório público; o banco de busca guarda os meses mais recentes (ver 2.4) |
| API | REST de leitura aberta, sem chave, com limite por IP, e download do arquivo por edição |
| Primeiro teste | Gmail pessoal e e-mail da SEFAZ do titular |

### 2.1 Boletim SEFAZ (primeira geração)

| Seção | Regra |
|---|---|
| Destaques | 3 a 5 itens escolhidos pelo Opus entre as seções abaixo |
| SEFAZ: contratações | Contratos, aditivos, apostilas, licitações, dispensas e inexigibilidades, atas e resultados da SEFAZ |
| SEFAZ: pessoal | Todas as movimentações, **nominais, sem exceção** (incluindo perícias, licenças, aposentadorias e REDA), agrupadas por tipo |
| SEFAZ: normas e atos | Portarias, instruções e atos administrativos da SEFAZ |
| SEFAZ: editais de intimação | Editais a contribuintes (INFAZ e IFMT), só como contagem por unidade |
| Legislação fiscal | Decretos e leis sobre tributos, RICMS, finanças e orçamento, mesmo fora do caderno da SEFAZ |
| Outros órgãos citando a SEFAZ | Ex.: cessão de servidor da SEFAZ, convênios, atos da PGE ou da SAEB que envolvam a SEFAZ |
| Governo: 1º e 2º escalão | Nomeação e exoneração, em todo o Executivo, de secretários e dirigentes máximos (1º escalão) e de subsecretários, chefes de gabinete, superintendentes, diretores-gerais e presidentes ou diretores de autarquias, fundações e estatais (2º escalão) |

Cada item traz um resumo de uma ou duas linhas e o link para o texto no DOE.

### 2.2 Entrega

- Um e-mail por dia, às 7h (horário da Bahia), só nos dias em que houver edição nova. *Padrão adotado:* entra também o sábado, quando há edição.
- O e-mail inclui suplementos e extras saídos desde o envio anterior; o que sair depois das 7h vai no dia seguinte.
- O e-mail é um só por pessoa, com uma seção por boletim assinado e por alerta que teve resultado.

### 2.3 Personalização

- **Boletins prontos mais alertas próprios.** A pessoa assina boletins (ex.: "Boletim SEFAZ", "Nomeações 1º e 2º escalão") e cria alertas (nome, unidade como GEINI, tipo de ato, palavra-chave).
- **Criação do alerta.** A pessoa descreve em texto livre o que quer. A IA converte o pedido num filtro estruturado, que aparece num formulário editável, com prévia do que teria chegado nos últimos 30 dias, antes de salvar.
- **Qualquer pessoa cria e compartilha boletins.** *Padrão adotado:* um boletim criado por usuário fica acessível só por link até o administrador destacá-lo no catálogo; o administrador pode ocultá-lo (moderação).
- **Inscrição aberta a qualquer e-mail.** Confirmação por e-mail (dupla confirmação), login por link mágico sem senha e descadastro em um clique (link e cabeçalho `List-Unsubscribe`).

### 2.4 Padrões adotados na implementação

- **Stack:** TypeScript de ponta a ponta. Next.js (App Router) na Vercel, scripts Node nos GitHub Actions e Postgres (Supabase) acessado por `DATABASE_URL`.
- **Login:** link mágico próprio, com token de uso único e cookie de sessão assinado, sem depender do Auth do Supabase. O Supabase serve só como Postgres hospedado e pode ser trocado por outro Postgres.
- **E-mail:** Resend. O plano grátis tem limite diário; ao crescer, plano pago ou Amazon SES.
- **IA na carga histórica:** não roda. Ela guarda texto e metadados do índice. A triagem por IA começa na entrada em produção, e a prévia de alertas usa filtros determinísticos (órgão, tipo e termos), que não dependem de IA.
- **Indexação:** páginas de publicação com `noindex` para buscadores. O texto é público no DOE, mas o site não precisa virar um buscador de nomes no Google.
- **Agendamento:** a rotina roda às 5h e às 6h (a segunda só age se a primeira falhou) e agenda a entrega para as 7h via `scheduledAt` do Resend, porque o cron do GitHub atrasa.
- **Retenção no banco:** medida em 22/12/2026, uma edição ocupa cerca de 4 MB no Postgres com os índices de busca. Doze meses (cerca de 1,2 GB) não cabem nos 500 MB do plano grátis do Supabase; o padrão ficou em 120 dias (`RETENCAO_DIAS`). No plano pago, basta subir para 365. O arquivo completo não muda.
- **Segundo boletim pronto:** "Nomeações 1º e 2º escalão", com a mesma regra da seção correspondente do Boletim SEFAZ.
- **Triagem por regra:** publicações dos cadernos Municípios e Diversos são classificadas sem IA.
- **Confirmação de login por botão:** o link do e-mail abre uma página com botão (POST), para que antivírus de e-mail corporativo que abrem links sozinhos não gastem o token.
- **Coleta a partir do Brasil:** a rotina roda no GitHub Actions (EUA), mas os pedidos ao DOE passam por `/api/interno/doe`, no próprio site, que roda na Vercel em São Paulo (`gru1`). O endpoint só busca os endereços da tabela da seção 1 e só atende a rotina deste repositório, que se identifica com o token OIDC do GitHub (sem segredo compartilhado). O limite de 2 requisições por segundo continua do lado da rotina. Rodando do Brasil, sem `DOE_RELAY_URL`, a coleta vai direto.
- **Busca sem acento:** o texto indexado e os termos buscados são normalizados (sem acento, minúsculas) antes do `to_tsvector('portuguese')`, sem depender da extensão `unaccent`.

## 3. Arquitetura

```
DOE (EGBA) ──coleta──▶ arquivo JSON (ramo dados) ──carga──▶ Postgres (Supabase)
                                                   │
                       triagem (Haiku) ◀───────────┤
                       boletim editorial (Opus) ◀──┤
                                                   ▼
                     Site + API (Vercel) ◀──── Postgres ────▶ envio diário (Resend)
```

## 4. Fora do escopo desta versão

- Outros diários (municípios, DOU e outros estados). O modelo de dados já prevê uma coluna `fonte`.
- Aplicativo móvel e notificações push.
