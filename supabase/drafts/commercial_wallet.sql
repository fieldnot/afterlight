-- Commercial beta draft: apply only to a disposable test database first.
begin;
create table public.genesis_wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 diamonds bigint not null default 0 check (diamonds >= 0),
 updated_at timestamptz not null default now()
);
create table public.genesis_wallet_ledger (
 event_id text primary key check (length(event_id) between 1 and 200),
 user_id uuid not null references public.genesis_wallets(user_id) on delete cascade,
 delta bigint not null check (delta <> 0),
 reason text not null check (length(reason) between 1 and 80),
 balance_after bigint not null check (balance_after >= 0),
 created_at timestamptz not null default now()
);
create index genesis_wallet_ledger_user_idx on public.genesis_wallet_ledger(user_id, created_at desc);
alter table public.genesis_wallets enable row level security;
alter table public.genesis_wallet_ledger enable row level security;
revoke all on public.genesis_wallets, public.genesis_wallet_ledger from public, anon, authenticated;
grant select on public.genesis_wallets, public.genesis_wallet_ledger to authenticated;
create policy wallet_read_own on public.genesis_wallets for select to authenticated using ((select auth.uid()) = user_id);
create policy ledger_read_own on public.genesis_wallet_ledger for select to authenticated using ((select auth.uid()) = user_id);
create schema if not exists genesis_private;
revoke all on schema genesis_private from public, anon, authenticated;
grant usage on schema genesis_private to service_role;
grant select, insert, update on public.genesis_wallets to service_role;
grant select, insert on public.genesis_wallet_ledger to service_role;
-- Trusted backend only. Never forward unverified client-supplied amounts or event IDs.
create function genesis_private.post_diamonds(p_user uuid,p_event text,p_delta bigint,p_reason text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_balance bigint; v_prior public.genesis_wallet_ledger%rowtype;
begin
 if p_user is null or p_event is null or p_delta is null or p_delta = 0 or p_reason is null then
 raise exception 'Invalid transaction'; end if;
 insert into public.genesis_wallets(user_id) values(p_user) on conflict do nothing;
 select diamonds into strict v_balance from public.genesis_wallets where user_id=p_user for update;
 select * into v_prior from public.genesis_wallet_ledger where event_id=p_event;
 if found then
  if v_prior.user_id <> p_user or v_prior.delta <> p_delta or v_prior.reason <> p_reason then
   raise exception 'Transaction identity conflict'; end if;
  return v_prior.balance_after;
 end if;
 if v_balance + p_delta < 0 then raise exception 'Insufficient diamonds'; end if;
 v_balance := v_balance + p_delta;
 update public.genesis_wallets set diamonds=v_balance,updated_at=now() where user_id=p_user;
 insert into public.genesis_wallet_ledger(event_id,user_id,delta,reason,balance_after)
 values(p_event,p_user,p_delta,p_reason,v_balance);
 return v_balance;
end $$;
revoke all on function genesis_private.post_diamonds(uuid,text,bigint,text) from public, anon, authenticated;
grant execute on function genesis_private.post_diamonds(uuid,text,bigint,text) to service_role;
commit;
