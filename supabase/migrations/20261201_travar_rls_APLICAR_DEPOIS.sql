-- Trava o banco: só a chave de serviço (o backend do Prospec) acessa dados e funções.
--
-- NÃO APLIQUE AGORA. Aplique só no passo 4 do DEPLOY-VPS.md, quando:
--   1. o backend estiver no ar em gr10.com.br/prospec/api;
--   2. o PR estiver no main e a VPS já estiver servindo o index.html novo;
--   3. o app tiver sido testado em gr10.com.br/prospec (carregar, editar, buscar, rota).
-- Depois disto, a chave anon (que ficou pública em versões antigas do site) não lê nem grava nada,
-- e o app antigo com login por e-mail para de funcionar de vez.
-- Para desfazer em emergência: veja "Voltar atrás" no DEPLOY-VPS.md.

-- Tabelas e sequências do schema public
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Funções (RPCs) do schema public. Gatilhos continuam funcionando: a permissão de um gatilho
-- é conferida quando ele é criado, não quando dispara.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- Funções auxiliares do schema privado
revoke execute on all functions in schema privado from public, anon, authenticated;
grant usage on schema privado to service_role;
grant execute on all functions in schema privado to service_role;

-- O que for criado no futuro também nasce fechado para anon e authenticated
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- Tempo real: o front não usa mais (o painel de uso consulta o backend de tempos em tempos)
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'uso_api') then
    alter publication supabase_realtime drop table public.uso_api;
  end if;
end $$;
