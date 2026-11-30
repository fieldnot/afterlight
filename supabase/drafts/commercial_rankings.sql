-- Staging only. Apply after commercial_alliance_research.sql.
-- Private views: trusted backend must authenticate callers and expose only public game stats.
-- Existing score is a strength proxy, not yet full HQ/gear power.
-- Recorded losses are NOT labeled kills until settlement semantics are verified.
begin;
create view genesis_private.player_competition with (security_invoker=true) as
with casualties as (
 select attacker_id as base_id, defender_losses::bigint as enemy_losses from public.afterlight_battle_reports
 where attacker_id<>defender_id
 union all
 select defender_id, attacker_losses::bigint from public.afterlight_battle_reports
 where attacker_id<>defender_id
), totals as (
 select base_id,sum(enemy_losses)::bigint as enemy_losses from casualties group by base_id
), stats as (
 select r.base_id,r.world_id,r.callsign,r.score::bigint as strength_proxy,
 coalesce(t.enemy_losses,0)::bigint as recorded_enemy_losses
 from public.afterlight_rankings r left join totals t on t.base_id=r.base_id
)
select *,row_number() over(partition by world_id order by strength_proxy desc,base_id) as strength_rank,
 row_number() over(partition by world_id order by recorded_enemy_losses desc,base_id) as losses_rank
from stats;
create view genesis_private.alliance_competition with (security_invoker=true) as
with tech as (
 select alliance_id,sum(level)::integer as technology_levels,
 coalesce(max(level) filter(where technology='capacity'),0) as capacity_level
 from public.genesis_alliance_technology group by alliance_id
), stats as (
 select a.id,a.world_id,a.tag,a.name,count(m.base_id) as members,
 coalesce(sum(p.strength_proxy),0)::bigint as strength_proxy,
 coalesce(t.technology_levels,0) as technology_levels,
 30+7*coalesce(t.capacity_level,0) as proposed_capacity,
 least(10,1+coalesce(t.technology_levels,0)/8) as proposed_alliance_level
 from public.afterlight_alliances a
 left join public.afterlight_memberships m on m.alliance_id=a.id
 left join genesis_private.player_competition p on p.base_id=m.base_id and p.world_id=a.world_id
 left join tech t on t.alliance_id=a.id
 group by a.id,a.world_id,a.tag,a.name,t.technology_levels,t.capacity_level
)
select *,row_number() over(partition by world_id order by strength_proxy desc,id) as strength_rank,
 row_number() over(partition by world_id order by technology_levels desc,id) as technology_rank
from stats;
revoke all on genesis_private.player_competition,genesis_private.alliance_competition from public,anon,authenticated;
grant select on genesis_private.player_competition,genesis_private.alliance_competition to service_role;
-- Release gates:
-- Verify loss fields distinguish permanent kills from wounded; exclude friendly farming.
-- For alliance kill rankings, record membership at settlement; do not sum current members' historical kills.
-- Add atomic capacity enforcement to all join paths; preserve existing members above proposed cap.
-- Add weekly settlement windows, NPC kills, actual HQ power, API pagination and UI.
commit;
