-- Olho no Diário: esquema inicial.
-- O texto de busca (coluna `busca`) é montado pela aplicação já sem acentos e em minúsculas,
-- para não depender da extensão unaccent; as consultas normalizam os termos do mesmo jeito.

create table edicoes (
  id integer primary key,                 -- id da edição no DOE
  fonte text not null default 'doe-ba',   -- previsto para outros diários
  data date not null,
  numero integer not null,
  suplemento boolean not null default false,
  tipo text not null,
  paginas integer,
  coletada_em timestamptz not null,
  total_publicacoes integer not null default 0,
  falhas integer not null default 0,
  boletim_data date                       -- data do boletim em que a edição entrou (null = ainda não entrou)
);
create index edicoes_data on edicoes (data);

create table publicacoes (
  id integer primary key,                 -- id da matéria no DOE
  edicao_id integer not null references edicoes (id) on delete cascade,
  data date not null,
  ordem integer not null,
  data_id integer,
  protocolo text,
  titulo text not null,
  caminho text[] not null,
  caderno text not null,
  orgao text,
  texto text not null,
  hash text not null,
  busca tsvector not null
);
create index publicacoes_edicao on publicacoes (edicao_id, ordem);
create index publicacoes_data on publicacoes (data desc, ordem);
create index publicacoes_orgao on publicacoes (orgao, data desc);
create index publicacoes_busca on publicacoes using gin (busca);

-- Classificação feita pelo modelo de triagem (uma por publicação; refeita se o texto mudar).
create table enriquecimentos (
  publicacao_id integer primary key references publicacoes (id) on delete cascade,
  hash_texto text not null,
  modelo text not null,
  versao integer not null,
  categoria text not null,
  resumo text not null,
  envolve_sefaz boolean not null default false,
  escalao smallint,                       -- 1 = 1º escalão, 2 = 2º escalão, null = não se aplica
  relevancia smallint not null default 0, -- 0 rotina … 3 destaque
  unidades text[] not null default '{}',  -- siglas de unidades da SEFAZ citadas (GEINI, DTI, SAT…)
  pessoas jsonb not null default '[]',    -- [{nome, cargo, orgao, movimento}]
  total_pessoas integer not null default 0,
  empresas jsonb not null default '[]',   -- [{nome, cnpj}]
  valor_total numeric(18, 2),
  criado_em timestamptz not null default now()
);
create index enriquecimentos_categoria on enriquecimentos (categoria);

create table perfis (
  id serial primary key,
  email text not null unique,
  nome text,
  confirmado_em timestamptz,
  descadastrado_em timestamptz,
  token_descadastro text not null unique,
  admin boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Um boletim é um conjunto de seções; cada seção tem um filtro.
-- tipo 'editorial' = composto pelo modelo editorial (ex.: Boletim SEFAZ); 'filtro' = lista do que casar com as seções.
-- Um alerta pessoal é um boletim do tipo 'filtro' com pessoal = true.
create table boletins (
  id serial primary key,
  slug text not null unique,
  titulo text not null,
  descricao text not null default '',
  tipo text not null check (tipo in ('editorial', 'filtro')),
  secoes jsonb not null default '[]',
  dono_id integer references perfis (id) on delete set null,
  pessoal boolean not null default false,
  destaque boolean not null default false,
  oculto boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table assinaturas (
  perfil_id integer not null references perfis (id) on delete cascade,
  boletim_id integer not null references boletins (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (perfil_id, boletim_id)
);
create index assinaturas_boletim on assinaturas (boletim_id);

-- Edição diária de cada boletim, já composta (o que vai no e-mail e na página pública).
create table edicoes_boletim (
  boletim_id integer not null references boletins (id) on delete cascade,
  data date not null,
  conteudo jsonb not null,
  total_itens integer not null default 0,
  gerado_em timestamptz not null default now(),
  primary key (boletim_id, data)
);

create table tokens (
  hash text primary key,                  -- sha256 do token enviado por e-mail
  perfil_id integer not null references perfis (id) on delete cascade,
  finalidade text not null check (finalidade in ('login', 'confirmacao')),
  destino text,                           -- caminho para onde ir depois do login
  expira_em timestamptz not null,
  usado_em timestamptz,
  criado_em timestamptz not null default now()
);

create table envios (
  id serial primary key,
  perfil_id integer not null references perfis (id) on delete cascade,
  data date not null,
  status text not null,                   -- agendado, enviado, falhou, vazio
  provedor_id text,
  erro text,
  itens integer not null default 0,
  criado_em timestamptz not null default now(),
  unique (perfil_id, data)
);

create table limites_api (
  chave text not null,
  janela timestamptz not null,
  contagem integer not null default 0,
  primary key (chave, janela)
);

-- Execuções do pipeline diário, para acompanhamento.
create table execucoes (
  id serial primary key,
  etapa text not null,
  data date,
  inicio timestamptz not null default now(),
  fim timestamptz,
  ok boolean,
  detalhes jsonb not null default '{}'
);

-- No Supabase, a Data API expõe o schema public; com RLS ligado e sem políticas, nada fica exposto por ela.
-- A aplicação conecta como dono das tabelas e não é afetada.
alter table edicoes enable row level security;
alter table publicacoes enable row level security;
alter table enriquecimentos enable row level security;
alter table perfis enable row level security;
alter table boletins enable row level security;
alter table assinaturas enable row level security;
alter table edicoes_boletim enable row level security;
alter table tokens enable row level security;
alter table envios enable row level security;
alter table limites_api enable row level security;
alter table execucoes enable row level security;
