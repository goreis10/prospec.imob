-- Prioridade parametrizável por organização e marcação de busca das avaliações do Google.

alter table public.organizacoes
  add column if not exists score_params jsonb not null
  default '{"peso_nota":60,"peso_volume":40,"ref_avaliacoes":500,"bayes":false,"m":20}'::jsonb;

alter table public.imobiliarias add column if not exists comentarios_em timestamptz;

-- Score 0–100. Pesos normalizados para somar 100. Com bayes, a nota vira média bayesiana
-- (v·R + m·C)/(v + m), em que C é a média das notas da cidade.
drop function if exists public.calc_score(numeric, integer);
create function public.calc_score(p_nota numeric, p_av integer, p_params jsonb default null, p_media numeric default null)
returns integer language sql immutable set search_path = '' as $$
  with p as (
    select coalesce((p_params->>'peso_nota')::numeric, 60) wn,
           coalesce((p_params->>'peso_volume')::numeric, 40) wv,
           greatest(coalesce((p_params->>'ref_avaliacoes')::numeric, 500), 2) ref,
           coalesce((p_params->>'bayes')::boolean, false) bayes,
           greatest(coalesce((p_params->>'m')::numeric, 20), 0) m,
           coalesce(p_av, 0) v
  )
  select case when wn + wv <= 0 then 0 else round(
    100 / (wn + wv) * (
      wn * (case when bayes and p_media is not null and v + m > 0
                 then (v * coalesce(p_nota, 0) + m * p_media) / (v + m)
                 else coalesce(p_nota, 0) end) / 5
      + wv * least(log(10::numeric, (v + 1)::numeric) / log(10::numeric, ref), 1)
    ))::integer end
  from p
$$;

create or replace function privado.score_lead(p_org uuid, p_imob uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select public.calc_score(i.nota, i.avaliacoes, o.score_params,
    (select avg(i2.nota) from public.leads l2 join public.imobiliarias i2 on i2.id = l2.imobiliaria_id
      where l2.org_id = p_org and i2.cidade is not distinct from i.cidade and i2.nota is not null))
  from public.imobiliarias i, public.organizacoes o
  where i.id = p_imob and o.id = p_org
$$;
revoke all on function privado.score_lead(uuid, uuid) from public;
grant execute on function privado.score_lead(uuid, uuid) to authenticated, service_role;

create or replace function public.leads_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.score := coalesce(privado.score_lead(new.org_id, new.imobiliaria_id), 0);
  new.atualizado_em := now();
  return new;
end $$;

create or replace function public.imob_after_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.nota is distinct from old.nota or new.avaliacoes is distinct from old.avaliacoes then
    -- o gatilho leads_before_write recalcula o score
    update public.leads set atualizado_em = now() where imobiliaria_id = new.id;
  end if;
  return null;
end $$;

-- Recalcula a prioridade dos leads da organização (RLS limita às linhas do usuário).
create or replace function public.recalcular_scores()
returns void language sql security invoker set search_path = '' as $$
  update public.leads set atualizado_em = now() where org_id = (select privado.minha_org());
$$;

-- Salva os parâmetros (só admin) e recalcula.
create or replace function public.salvar_score_params(p jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v jsonb; wn numeric;
begin
  if (select privado.meu_papel()) <> 'admin' then
    raise exception 'Só o admin altera os pesos da prioridade';
  end if;
  wn := least(greatest(coalesce((p->>'peso_nota')::numeric, 60), 0), 100);
  v := jsonb_build_object(
    'peso_nota', wn,
    'peso_volume', 100 - wn,
    'ref_avaliacoes', least(greatest(coalesce((p->>'ref_avaliacoes')::numeric, 500), 10), 10000),
    'bayes', coalesce((p->>'bayes')::boolean, false),
    'm', least(greatest(coalesce((p->>'m')::numeric, 20), 0), 200));
  update public.organizacoes set score_params = v where id = (select privado.minha_org());
  perform public.recalcular_scores();
  return v;
end $$;

revoke all on function public.recalcular_scores() from public, anon;
revoke all on function public.salvar_score_params(jsonb) from public, anon;
grant execute on function public.recalcular_scores() to authenticated;
grant execute on function public.salvar_score_params(jsonb) to authenticated;
