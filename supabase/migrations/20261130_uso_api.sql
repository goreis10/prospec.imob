-- Registro das consultas ao Google feitas pelo app, para o painel de uso no cabeçalho.
create table if not exists public.uso_api (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizacoes(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  api text not null check (api in ('busca', 'avaliacoes', 'rota', 'endereco')),
  qtd int not null default 1 check (qtd between 1 and 50),
  criado_em timestamptz not null default now()
);
create index if not exists uso_api_org_criado_idx on public.uso_api (org_id, criado_em desc);

alter table public.uso_api enable row level security;
drop policy if exists uso_select on public.uso_api;
create policy uso_select on public.uso_api for select
  using (org_id = (select privado.minha_org()));
drop policy if exists uso_insert on public.uso_api;
create policy uso_insert on public.uso_api for insert
  with check (org_id = (select privado.minha_org()) and user_id = (select auth.uid()));
grant select, insert on public.uso_api to authenticated;

-- Tempo real: o painel recebe cada consulta nova na hora, em todos os aparelhos.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'uso_api') then
    alter publication supabase_realtime add table public.uso_api;
  end if;
end $$;
