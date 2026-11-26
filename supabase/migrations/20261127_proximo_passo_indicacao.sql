-- Próximo passo de cada lead, indicação entre imobiliárias e cadastro manual de lead.

alter table public.leads
  add column if not exists proximo_tipo text,
  add column if not exists proximo_em timestamptz,
  add column if not exists proximo_contato text,
  add column if not exists proximo_obs text,
  add column if not exists indicado_por uuid references public.leads(id) on delete set null;

create index if not exists leads_org_proximo_em_idx on public.leads (org_id, proximo_em);
create index if not exists leads_indicado_por_idx on public.leads (indicado_por);

-- Cria imobiliária (fora do Google) + lead da organização do usuário.
-- imobiliarias só aceita escrita do service role; por isso a função é security definer e valida papel e origem.
create or replace function public.criar_lead_manual(
  p_nome text, p_cidade text, p_uf text,
  p_endereco text default null, p_telefone text default null,
  p_lat double precision default null, p_lng double precision default null,
  p_indicado_por uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid := privado.minha_org(); v_imob uuid; v_lead uuid;
begin
  if v_org is null or privado.meu_papel()::text not in ('admin', 'prospector', 'sdr') then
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
  values (v_org, v_imob, auth.uid(), p_indicado_por)
  returning id into v_lead;
  return v_lead;
end $$;

revoke all on function public.criar_lead_manual(text, text, text, text, text, double precision, double precision, uuid) from public, anon;
grant execute on function public.criar_lead_manual(text, text, text, text, text, double precision, double precision, uuid) to authenticated;
