create table public.afterlight_convoy_sandbox_rewards (
 player_id uuid primary key references auth.users(id) on delete cascade,
 checkout_id text not null unique check (checkout_id like 'cs_test_%'),
 gold_convoy boolean not null default true,
 five_minute_speedups integer not null default 3 check (five_minute_speedups between 0 and 3)
);
alter table public.afterlight_convoy_sandbox_rewards enable row level security;
revoke all on public.afterlight_convoy_sandbox_rewards from public, anon, authenticated;
grant select (player_id,gold_convoy,five_minute_speedups) on public.afterlight_convoy_sandbox_rewards to authenticated;
create policy read_own_convoy_test on public.afterlight_convoy_sandbox_rewards for select to authenticated using (player_id=(select auth.uid()));