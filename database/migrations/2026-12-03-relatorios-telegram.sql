alter table historico_precos
  add column if not exists execucao_id uuid references execucoes_robo(id) on delete set null;

create index if not exists idx_historico_precos_execucao
  on historico_precos(execucao_id);

create table if not exists relatorios_enviados (
  id uuid primary key default gen_random_uuid(),
  data_referencia date not null,
  tipo text not null,
  execucao_id uuid references execucoes_robo(id) on delete set null,
  caminho_arquivo text not null default '',
  enviado_em timestamptz,
  erro text,
  created_at timestamptz not null default now(),
  unique (data_referencia, tipo)
);

create index if not exists idx_relatorios_enviados_data
  on relatorios_enviados(data_referencia desc, tipo);
