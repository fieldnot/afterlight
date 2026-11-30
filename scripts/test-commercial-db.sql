\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create table public.afterlight_bases(id uuid primary key, owner_id uuid references auth.users, world_id integer not null, unique(owner_id,world_id));
create table public.afterlight_alliances(id uuid primary key default gen_random_uuid(), world_id integer not null, founder_base uuid unique references public.afterlight_bases, name text not null, tag text not null, unique(world_id,name),unique(world_id,tag));
create table public.afterlight_memberships(base_id uuid primary key references public.afterlight_bases,alliance_id uuid references public.afterlight_alliances);
grant select,insert,update on all tables in schema public to service_role;
\ir ../supabase/drafts/commercial_wallet.sql
\ir ../supabase/drafts/commercial_alliance.sql
\ir ../supabase/drafts/commercial_alliance_research.sql
\ir ../supabase/drafts/commercial_passes.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into public.afterlight_bases values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',1),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002',1);
set role service_role;
do $$
declare u uuid:='00000000-0000-0000-0000-000000000001'; v uuid:='00000000-0000-0000-0000-000000000002'; a uuid; i integer; e uuid; n integer;
begin
 if genesis_private.post_diamonds(u,'test-credit',1000,'test')<>1000 then raise exception 'Credit failed'; end if;
 if genesis_private.post_diamonds(u,'test-credit',1000,'test')<>1000 then raise exception 'Retry failed'; end if;
 if (select diamonds from public.genesis_wallets where user_id=u)<>1000 then raise exception 'Duplicate credit'; end if;
 begin
 perform genesis_private.found_alliance(v,1,'Poor Team','POOR');
 raise exception 'Unexpected success';
 exception when others then if sqlerrm<>'Insufficient diamonds' then raise; end if; end;
 if exists(select 1 from public.afterlight_alliances where tag='POOR') then raise exception 'Failed creation left data'; end if;
 a:=genesis_private.found_alliance(u,1,'Test Team','TEST');
 if genesis_private.found_alliance(u,1,'Test Team','TEST')<>a then raise exception 'Founding retry failed'; end if;
 if (select diamonds from public.genesis_wallets where user_id=u)<>500 then raise exception 'Wrong founding charge'; end if;
 for i in 1..10 loop
 e:=gen_random_uuid();
 perform genesis_private.alliance_donate(u,1,'attack',e);
 perform genesis_private.alliance_donate(u,1,'attack',e);
 end loop;
 if (select diamonds from public.genesis_wallets where user_id=u)<>400 then raise exception 'Duplicate donations'; end if;
 perform genesis_private.alliance_start(u,1,'attack');
 begin
 perform genesis_private.alliance_finish(u,1,'attack');
 raise exception 'Unexpected success';
 exception when others then if sqlerrm<>'Research still running' then raise; end if; end;
 update public.genesis_alliance_technology set finishes_at=now()-interval '1 minute' where alliance_id=a and technology='attack';
 if genesis_private.alliance_finish(u,1,'attack')<>1 then raise exception 'Research completion failed'; end if;
 perform genesis_private.activate_pass(u,'test-pass','survivor');
 perform genesis_private.activate_pass(u,'test-pass','survivor');
 update public.genesis_pass_entitlements set starts_at=now()-interval '49 hours' where purchase_key='test-pass';
 n:=genesis_private.accrue_pass(u,'test-pass');
 if n<>200 or genesis_private.accrue_pass(u,'test-pass')<>0 then raise exception 'Pass accrual failed'; end if;
 if (select diamonds from public.genesis_wallets where user_id=u)<>1100 then raise exception 'Wrong final balance'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
 if exists(select 1 from public.genesis_wallets where user_id='00000000-0000-0000-0000-000000000001') then raise exception 'Wallet privacy failed'; end if;
 if has_table_privilege(current_user,'public.genesis_wallets','UPDATE') then raise exception 'Client can write wallet'; end if;
end $$;
reset role;
select 'Commercial transaction assertions passed' as result;
