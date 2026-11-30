-- Depends on commercial_wallet.sql. Staging only; not a production migration.
-- Trusted backend must authenticate the caller and derive p_user from verified JWT.
-- HQ eligibility remains a release gate: no authoritative HQ column exists today.
begin;
create function genesis_private.found_alliance(p_user uuid,p_world integer,p_name text,p_tag text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_base uuid; v_id uuid; v_existing public.afterlight_alliances%rowtype;
begin
 if p_user is null or p_world is null or p_name is null or p_tag is null then raise exception 'Invalid request'; end if;
 if p_name !~ '^[A-Za-z0-9 _-]{3,24}$' or p_tag !~ '^[A-Z0-9]{2,5}$' then raise exception 'Invalid alliance name or tag'; end if;
 select id into v_base from public.afterlight_bases where owner_id=p_user and world_id=p_world for update;
 if not found then raise exception 'Establish a civilization first'; end if;
 select * into v_existing from public.afterlight_alliances where founder_base=v_base;
 if found then
   if v_existing.name=p_name and v_existing.tag=p_tag and exists(select 1 from public.genesis_wallet_ledger where event_id='alliance-found:'||v_existing.id::text and user_id=p_user and delta=-500) and exists(select 1 from public.afterlight_memberships where base_id=v_base and alliance_id=v_existing.id) then
     return v_existing.id;
   end if;
   raise exception 'Already founded an alliance';
 end if;
 if exists(select 1 from public.afterlight_memberships where base_id=v_base) then raise exception 'Already in an alliance'; end if;
 insert into public.afterlight_alliances(world_id,founder_base,name,tag) values(p_world,v_base,p_name,p_tag) returning id into v_id;
 perform genesis_private.post_diamonds(p_user,'alliance-found:'||v_id::text,-500,'alliance_creation');
 insert into public.afterlight_memberships(base_id,alliance_id) values(v_base,v_id);
 return v_id;
end $$;
revoke all on function genesis_private.found_alliance(uuid,integer,text,text) from public, anon, authenticated;
grant execute on function genesis_private.found_alliance(uuid,integer,text,text) to service_role;
-- Enable only at coordinated cutover after frontend and authenticated API are ready:
-- revoke insert on public.afterlight_alliances from anon, authenticated;
-- Validate inherited privileges and RLS policies before cutover.
commit;
