-- Contatos de cada imobiliária (lead): lista de {nome, cargo, telefone}.
-- Segue as políticas RLS da tabela leads (só a organização vê; admin/prospector/sdr editam).
alter table public.leads add column if not exists contatos jsonb not null default '[]'::jsonb;

-- Aproveita o nome de contato que já existia.
update public.leads
set contatos = jsonb_build_array(jsonb_build_object('nome', contato_nome, 'cargo', '', 'telefone', ''))
where coalesce(contato_nome, '') <> '' and contatos = '[]'::jsonb;
