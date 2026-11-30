-- Staging draft, depends on commercial_wallet.sql. Trusted server only.
begin;
create table public.genesis_alliance_technology (
 alliance_id uuid not null references public.afterlight_alliances(id) on delete cascade,
 technology text not null check (technology in ('attack','defense','gathering','construction','research','training','healing','capacity')),
 level integer not null default 0 check(level between 0 and 10),
 points bigint not null default 0 check(points>=0),
 finishes_at timestamptz,
 primary key(alliance_id,technology)
);
create unique index genesis_one_active_research on public.genesis_alliance_technology(alliance_id) where finishes_at is not null;
create table public.genesis_alliance_donations (
 event_id uuid primary key,
 alliance_id uuid not null references public.afterlight_alliances(id) on delete cascade,
 base_id uuid not null references public.afterlight_bases(id) on delete cascade,
 technology text not null,
 points integer not null check(points=100),
 donated_at timestamptz not null default now()
);
create index genesis_donation_daily on public.genesis_alliance_donations(base_id,donated_at);
alter table public.genesis_alliance_technology enable row level security;
alter table public.genesis_alliance_donations enable row level security;
revoke all on public.genesis_alliance_technology,public.genesis_alliance_donations from public,anon,authenticated;
grant select,insert,update on public.genesis_alliance_technology to service_role;
grant select,insert on public.genesis_alliance_donations to service_role;
-- p_user is derived exclusively from verified identity by the trusted caller.
create function genesis_private.alliance_donate(p_user uuid,p_world integer,p_tech text,p_event uuid)
returns bigint language plpgsql security invoker set search_path='' as $$
declare b uuid; a uuid; t public.genesis_alliance_technology%rowtype; prior public.genesis_alliance_donations%rowtype;
begin
 if p_user is null or p_event is null or p_tech is null then raise exception 'Invalid request'; end if;
 select id into strict b from public.afterlight_bases where owner_id=p_user and world_id=p_world for update;
 select alliance_id into strict a from public.afterlight_memberships where base_id=b for update;
 perform 1 from public.afterlight_alliances where id=a for update;
 select * into prior from public.genesis_alliance_donations where event_id=p_event;
 if found then
  if prior.base_id<>b or prior.alliance_id<>a or prior.technology<>p_tech then raise exception 'Event conflict'; end if;
  return 0; -- already credited; caller refreshes current progress
 end if;
 if (select count(*) from public.genesis_alliance_donations where base_id=b and donated_at >= date_trunc('day',now(),'UTC'))>=10 then raise exception 'Daily donation limit'; end if;
 insert into public.genesis_alliance_technology(alliance_id,technology) values(a,p_tech) on conflict do nothing;
 select * into strict t from public.genesis_alliance_technology where alliance_id=a and technology=p_tech for update;
 if t.level=10 or t.finishes_at is not null or t.points>=1000*(t.level+1) then raise exception 'Research full or active'; end if;
 perform genesis_private.post_diamonds(p_user,'alliance-donation:'||p_event::text,-10,'alliance_research');
 insert into public.genesis_alliance_donations(event_id,alliance_id,base_id,technology,points) values(p_event,a,b,p_tech,100);
 update public.genesis_alliance_technology set points=points+100 where alliance_id=a and technology=p_tech returning points into t.points;
 return t.points;
end $$;
create function genesis_private.alliance_start(p_user uuid,p_world integer,p_tech text)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare a uuid; t public.genesis_alliance_technology%rowtype; deadline timestamptz;
begin
 select x.id into strict a from public.afterlight_alliances x join public.afterlight_bases b on b.id=x.founder_base join public.afterlight_memberships m on m.base_id=b.id and m.alliance_id=x.id where b.owner_id=p_user and b.world_id=p_world for update of x;
 select * into strict t from public.genesis_alliance_technology where alliance_id=a and technology=p_tech for update;
 if t.finishes_at is not null then return t.finishes_at; end if;
 if t.level>=10 or t.points<1000*(t.level+1) then raise exception 'Insufficient research points'; end if;
 if t.level>=2 and p_tech not in ('attack','gathering') and not exists(select 1 from public.genesis_alliance_technology where alliance_id=a and technology=case when p_tech in ('defense','training','healing') then 'attack' else 'gathering' end and level>=t.level) then raise exception 'Prerequisite missing'; end if;
 deadline:=now()+make_interval(mins=>30*(t.level+1)*(t.level+1));
 update public.genesis_alliance_technology set finishes_at=deadline,points=points-1000*(t.level+1) where alliance_id=a and technology=p_tech;
 return deadline;
end $$;
create function genesis_private.alliance_finish(p_user uuid,p_world integer,p_tech text)
returns integer language plpgsql security invoker set search_path='' as $$
declare a uuid; t public.genesis_alliance_technology%rowtype;
begin
 select m.alliance_id into strict a from public.afterlight_memberships m join public.afterlight_bases b on b.id=m.base_id where b.owner_id=p_user and b.world_id=p_world;
 perform 1 from public.afterlight_alliances where id=a for update;
 select * into strict t from public.genesis_alliance_technology where alliance_id=a and technology=p_tech for update;
 if t.finishes_at is null then return t.level; end if;
 if t.finishes_at>now() then raise exception 'Research still running'; end if;
 update public.genesis_alliance_technology set level=level+1,finishes_at=null where alliance_id=a and technology=p_tech returning level into t.level;
 return t.level;
end $$;
revoke all on function genesis_private.alliance_donate(uuid,integer,text,uuid),genesis_private.alliance_start(uuid,integer,text),genesis_private.alliance_finish(uuid,integer,text) from public,anon,authenticated;
grant execute on function genesis_private.alliance_donate(uuid,integer,text,uuid),genesis_private.alliance_start(uuid,integer,text),genesis_private.alliance_finish(uuid,integer,text) to service_role;
commit;
