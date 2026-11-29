-- Optional private, owner-scoped portable bundle storage. Apply only to an authorized project.
-- Supabase supplies auth.users, auth.uid(), anon and authenticated.
begin;
create table if not exists public.join_bundles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('review', 'decisions')),
  room_id uuid not null,
  bundle jsonb not null check (jsonb_typeof(bundle) = 'object'),
  created_at timestamptz not null default now(),
  constraint join_bundle_schema check (
    coalesce((kind = 'review' and bundle->>'schema' = 'join.portable-review/v1') or
    (kind = 'decisions' and bundle->>'schema' = 'join.review-decision/v1'), false)
  ),
  constraint join_bundle_room check (
    coalesce((kind = 'review' and bundle->'receipt'->'review'->>'id' = room_id::text) or
    (kind = 'decisions' and bundle->>'room' = room_id::text), false)
  ),
  constraint join_bundle_size check (octet_length(bundle::text) <= 1000000)
);
create index if not exists join_bundles_owner_created on public.join_bundles(owner_id, created_at desc);
alter table public.join_bundles enable row level security;
alter table public.join_bundles force row level security;
revoke all on table public.join_bundles from public, anon, authenticated;
grant select, insert, delete on table public.join_bundles to authenticated;
drop policy if exists join_bundles_owner_select on public.join_bundles;
create policy join_bundles_owner_select on public.join_bundles for select to authenticated using ((select auth.uid()) = owner_id);
drop policy if exists join_bundles_owner_insert on public.join_bundles;
create policy join_bundles_owner_insert on public.join_bundles for insert to authenticated with check ((select auth.uid()) = owner_id);
drop policy if exists join_bundles_owner_delete on public.join_bundles;
create policy join_bundles_owner_delete on public.join_bundles for delete to authenticated using ((select auth.uid()) = owner_id);
-- Immutable snapshots: clients have no UPDATE, TRUNCATE or sharing grant.
commit;
