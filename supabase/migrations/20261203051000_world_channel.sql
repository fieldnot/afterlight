create table public.afterlight_world_messages (
 id bigint generated always as identity primary key,
 base_id uuid not null references public.afterlight_bases(id) on delete cascade,
 body text not null check (length(btrim(body)) between 1 and 300),
 created_at timestamptz not null default now()
);
alter table public.afterlight_world_messages enable row level security;
revoke all on public.afterlight_world_messages from public, anon, authenticated;
grant select on public.afterlight_world_messages to authenticated;
create policy genesis_read on public.afterlight_world_messages for select to authenticated
using (exists(select 1 from public.afterlight_bases where owner_id=(select auth.uid()) and world_id=1));
create index afterlight_world_sender_time on public.afterlight_world_messages(base_id,created_at desc);
create function public.afterlight_send_world_message(message text) returns void
language plpgsql security definer set search_path='' as $$
declare sender uuid;
begin
 select id into sender from public.afterlight_bases where owner_id=auth.uid() and world_id=1 for update;
 if sender is null then raise exception 'A Genesis base is required'; end if;
 if exists(select 1 from public.afterlight_world_messages where base_id=sender and created_at>clock_timestamp()-interval '4 seconds') then raise exception 'Wait four seconds between messages'; end if;
 insert into public.afterlight_world_messages(base_id,body) values(sender,btrim(message));
end $$;
revoke all on function public.afterlight_send_world_message(text) from public,anon;
grant execute on function public.afterlight_send_world_message(text) to authenticated;
