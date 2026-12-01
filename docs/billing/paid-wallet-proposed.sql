-- Proposed purchase ledger. Deploy only after staging review.
-- No client may create grants; only a trusted receipt verifier may call the RPC.
begin;
create table public.afterlight_paid_wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 diamonds bigint not null default 0 check (diamonds >= 0),
 vip_xp bigint not null default 0 check (vip_xp >= 0)
);
create table public.afterlight_verified_purchases (
 platform text not null check (platform in ('apple','google')),
 transaction_id text not null check (length(transaction_id) between 1 and 512),
 user_id uuid not null references auth.users(id) on delete restrict,
 product_id text not null,
 diamonds bigint not null check (diamonds > 0),
 vip_xp bigint not null check (vip_xp >= 0),
 granted_at timestamptz not null default now(),
 primary key (platform,transaction_id)
);
alter table public.afterlight_paid_wallets enable row level security;
alter table public.afterlight_verified_purchases enable row level security;
revoke all on public.afterlight_paid_wallets,public.afterlight_verified_purchases from public,anon,authenticated;
grant select on public.afterlight_paid_wallets to authenticated;
create policy wallet_read_own on public.afterlight_paid_wallets for select to authenticated using (auth.uid()=user_id);
-- Caller must independently verify store signature/token, app identifier, environment,
-- ownership binding and paid/non-revoked status BEFORE calling this function.
create function public.afterlight_grant_verified_purchase(p_platform text,p_transaction text,p_user uuid,p_product text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d bigint; x bigint; inserted integer;
begin
 if p_platform is null or p_platform not in ('apple','google') or p_user is null or p_transaction is null or length(p_transaction) not between 1 and 512 then
  raise exception 'Invalid verified transaction';
 end if;
 select v.d,v.x into d,x from (values
 ('afterlight.diamonds.survivor',100,100),
 ('afterlight.diamonds.commander',550,500),
 ('afterlight.diamonds.expansion',1200,1000),
 ('afterlight.diamonds.dominion',2600,2000),
 ('afterlight.diamonds.legendary',7000,5000),
 ('afterlight.diamonds.emperor',15000,10000)
 ) as v(product,d,x) where v.product=p_product;
 if d is null then raise exception 'Unknown product'; end if;
 insert into public.afterlight_verified_purchases(platform,transaction_id,user_id,product_id,diamonds,vip_xp)
 values(p_platform,p_transaction,p_user,p_product,d,x)
 on conflict(platform,transaction_id) do nothing;
 get diagnostics inserted = row_count;
 if inserted=0 then
  if not exists(select 1 from public.afterlight_verified_purchases where platform=p_platform and transaction_id=p_transaction and user_id=p_user and product_id=p_product) then
   raise exception 'Transaction ownership or product mismatch';
  end if;
  return false;
 end if;
 insert into public.afterlight_paid_wallets(user_id,diamonds,vip_xp) values(p_user,d,x)
 on conflict(user_id) do update set diamonds=afterlight_paid_wallets.diamonds+excluded.diamonds,vip_xp=afterlight_paid_wallets.vip_xp+excluded.vip_xp;
 return true;
end;
$$;
revoke all on function public.afterlight_grant_verified_purchase(text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.afterlight_grant_verified_purchase(text,text,uuid,text) to service_role;
commit;
