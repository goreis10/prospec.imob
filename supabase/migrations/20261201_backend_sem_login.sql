-- Prepara o banco para o backend do Prospec (gr10.com.br/prospec/api) sem quebrar o app atual.
-- APLICAR ANTES do merge do PR (passo 1 do DEPLOY-VPS.md).
--
-- O backend fala com o Supabase pela chave de serviço. Nessas chamadas não há usuário logado,
-- então auth.uid() chega vazio. Por isso as funções abaixo ganham o parâmetro p_user:
-- - quem chama com a chave de serviço (o backend) informa o usuário em p_user;
-- - quem chama logado (o app antigo) continua igual: p_user é ignorado e vale auth.uid();
-- - quem chama só com a chave anon não consegue nada (usuário vazio).

create or replace function privado.usuario_efetivo(p_user uuid)
returns uuid language sql stable set search_path = '' as $$
  select case
    when auth.uid() is not null then auth.uid()
    when coalesce(auth.role(), '') = 'service_role' then p_user
    else null
  end
$$;
revoke all on function privado.usuario_efetivo(uuid) from public;
grant usage on schema privado to service_role;
grant execute on function privado.usuario_efetivo(uuid) to authenticated, service_role;

-- Recalcula a prioridade dos leads da organização do usuário.
drop function if exists public.recalcular_scores();
create or replace function public.recalcular_scores(p_user uuid default null)
returns void language sql security invoker set search_path = '' as $$
  update public.leads set atualizado_em = now()
  where org_id = (select org_id from public.perfis where id = privado.usuario_efetivo(p_user));
$$;

-- Salva os pesos da prioridade (só admin) e recalcula.
drop function if exists public.salvar_score_params(jsonb);
create or replace function public.salvar_score_params(p jsonb, p_user uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v jsonb; wn numeric; v_user uuid := privado.usuario_efetivo(p_user); v_org uuid; v_papel text;
begin
  select org_id, papel::text into v_org, v_papel from public.perfis where id = v_user;
  if v_org is null or v_papel <> 'admin' then
    raise exception 'Só o admin altera os pesos da prioridade';
  end if;
  wn := least(greatest(coalesce((p->>'peso_nota')::numeric, 60), 0), 100);
  v := jsonb_build_object(
    'peso_nota', wn,
    'peso_volume', 100 - wn,
    'ref_avaliacoes', least(greatest(coalesce((p->>'ref_avaliacoes')::numeric, 500), 10), 10000),
    'bayes', coalesce((p->>'bayes')::boolean, false),
    'm', least(greatest(coalesce((p->>'m')::numeric, 20), 0), 200));
  update public.organizacoes set score_params = v where id = v_org;
  perform public.recalcular_scores(v_user);
  return v;
end $$;

-- Cria imobiliária fora do Google + lead da organização do usuário.
drop function if exists public.criar_lead_manual(text, text, text, text, text, double precision, double precision, uuid);
create or replace function public.criar_lead_manual(
  p_nome text, p_cidade text, p_uf text,
  p_endereco text default null, p_telefone text default null,
  p_lat double precision default null, p_lng double precision default null,
  p_indicado_por uuid default null, p_user uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := privado.usuario_efetivo(p_user); v_org uuid; v_papel text; v_imob uuid; v_lead uuid;
begin
  select org_id, papel::text into v_org, v_papel from public.perfis where id = v_user;
  if v_org is null or v_papel not in ('admin', 'prospector', 'sdr') then
    raise exception 'Sem permissão para criar leads';
  end if;
  if coalesce(trim(p_nome), '') = '' or coalesce(trim(p_cidade), '') = '' then
    raise exception 'Informe o nome e a cidade';
  end if;
  if p_indicado_por is not null and not exists (select 1 from public.leads where id = p_indicado_por and org_id = v_org) then
    raise exception 'Lead de origem inválido';
  end if;
  insert into public.imobiliarias (place_id, nome, cidade, uf, endereco, telefone, lat, lng, avaliacoes, coletado_em)
  values ('manual:' || gen_random_uuid(), trim(p_nome), trim(p_cidade),
          nullif(upper(left(trim(coalesce(p_uf, '')), 2)), ''), nullif(trim(p_endereco), ''),
          nullif(trim(p_telefone), ''), p_lat, p_lng, 0, now())
  returning id into v_imob;
  insert into public.leads (org_id, imobiliaria_id, responsavel_id, indicado_por)
  values (v_org, v_imob, v_user, p_indicado_por)
  returning id into v_lead;
  return v_lead;
end $$;

-- Mudança de estágio gera histórico. Pelo backend não há auth.uid(): o autor vira o responsável pelo lead.
create or replace function public.leads_after_stage()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.estagio is distinct from old.estagio then
    insert into public.interacoes (lead_id, org_id, autor_id, canal, texto)
    values (new.id, new.org_id, coalesce(auth.uid(), new.responsavel_id), 'sistema', 'Estágio: ' || new.estagio::text);
  end if;
  return null;
end $$;

-- Permissões: o app antigo (authenticated) continua funcionando até a migração de trava.
revoke all on function public.recalcular_scores(uuid) from public, anon;
revoke all on function public.salvar_score_params(jsonb, uuid) from public, anon;
revoke all on function public.criar_lead_manual(text, text, text, text, text, double precision, double precision, uuid, uuid) from public, anon;
grant execute on function public.recalcular_scores(uuid) to authenticated, service_role;
grant execute on function public.salvar_score_params(jsonb, uuid) to authenticated, service_role;
grant execute on function public.criar_lead_manual(text, text, text, text, text, double precision, double precision, uuid, uuid) to authenticated, service_role;
