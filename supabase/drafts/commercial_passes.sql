-- Staging only. Depends on commercial_wallet.sql.
-- Trusted backend must verify store transaction, product, environment, account binding and refunds.
begin;
create table public.genesis_pass_entitlements (
 purchase_key text primary key check(length(purchase_key) between 1 and 120),
 user_id uuid not null references auth.users(id) on delete cascade,
 tier text not null check(tier in ('survivor','commander','dominion')),
 starts_at timestamptz not null default now(),
 revoked_at timestamptz,
 days_granted integer not null default 0 check(days_granted between 0 and 30)
);
create index genesis_pass_user_idx on public.genesis_pass_entitlements(user_id,starts_at);
alter table public.genesis_pass_entitlements enable row level security;
revoke all on public.genesis_pass_entitlements from public,anon,authenticated;
grant select on public.genesis_pass_entitlements to authenticated;
create policy pass_read_own on public.genesis_pass_entitlements for select to authenticated using ((select auth.uid())=user_id);
grant select,insert,update on public.genesis_pass_entitlements to service_role;
create function genesis_private.activate_pass(p_user uuid,p_purchase text,p_tier text)
returns void language plpgsql security invoker set search_path='' as $$
declare r public.genesis_pass_entitlements%rowtype; bonus integer;
begin
 if p_user is null or p_purchase is null or p_tier is null then raise exception 'Invalid pass'; end if;
 bonus:=case p_tier when 'survivor' then 500 when 'commander' then 1000 when 'dominion' then 2000 else null end;
 if bonus is null then raise exception 'Invalid tier'; end if;
 insert into public.genesis_wallets(user_id) values(p_user) on conflict do nothing;
 perform 1 from public.genesis_wallets where user_id=p_user for update;
 select * into r from public.genesis_pass_entitlements where purchase_key=p_purchase;
 if found then
 if r.user_id<>p_user or r.tier<>p_tier then raise exception 'Purchase conflict'; end if;
 return;
 end if;
 -- No overlapping passes in the initial beta. Checkout must preflight eligibility.
 if exists(select 1 from public.genesis_pass_entitlements where user_id=p_user and revoked_at is null and starts_at+interval '720 hours'>now()) then raise exception 'An active pass already exists'; end if;
 insert into public.genesis_pass_entitlements(purchase_key,user_id,tier) values(p_purchase,p_user,p_tier);
 perform genesis_private.post_diamonds(p_user,'pass-start:'||p_purchase,bonus,'verified_pass_purchase');
end $$;
create function genesis_private.accrue_pass(p_user uuid,p_purchase text)
returns integer language plpgsql security invoker set search_path='' as $$
declare r public.genesis_pass_entitlements%rowtype; due integer; daily integer; d integer; granted integer:=0;
begin
 perform 1 from public.genesis_wallets where user_id=p_user for update;
 select * into strict r from public.genesis_pass_entitlements where user_id=p_user and purchase_key=p_purchase for update;
 if r.revoked_at is not null then return 0; end if;
 due:=greatest(0,least(30,floor(extract(epoch from (now()-r.starts_at))/86400)::integer));
 daily:=case r.tier when 'survivor' then 100 when 'commander' then 200 else 400 end;
 for d in r.days_granted+1..due loop
 perform genesis_private.post_diamonds(p_user,'pass-day:'||p_purchase||':'||d,daily,'pass_daily_accrual');
 granted:=granted+daily;
 end loop;
 update public.genesis_pass_entitlements set days_granted=greatest(days_granted,due) where purchase_key=p_purchase;
 return granted;
end $$;
revoke all on function genesis_private.activate_pass(uuid,text,text),genesis_private.accrue_pass(uuid,text) from public,anon,authenticated;
grant execute on function genesis_private.activate_pass(uuid,text,text),genesis_private.accrue_pass(uuid,text) to service_role;
-- Release gates: verified native receipts, refund/revocation handling,
-- scheduled accrual or authenticated refresh, effective timer bonuses,
-- missed-day tests, cross-platform purchase deduplication, store sandbox testing.
commit;
