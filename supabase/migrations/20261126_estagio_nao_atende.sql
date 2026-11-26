-- Novo estágio do lead: "Não atende o produto MOSAICO" (entre Parceria e Perdido).
-- Descobre o nome do tipo enum da coluna leads.estagio e acrescenta o valor.
do $$
declare t text;
begin
  select format_type(atttypid, null) into t
  from pg_attribute where attrelid = 'public.leads'::regclass and attname = 'estagio';
  execute format('alter type %s add value if not exists %L before %L', t, 'nao_atende', 'perdido');
end $$;
