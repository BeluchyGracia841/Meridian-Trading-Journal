-- Meridian: run this once in the Supabase SQL editor. Safe to run again.
-- One generic table holds every synced record. Row level security keeps each
-- user's rows private, so the public "anon" key can ship in the browser.

create table if not exists public.records (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  collection text        not null check (collection in ('trades','accounts','strategies','plans','mistakes','routines','checkins','reviews','lessons','payouts','shots','backtests','tplan','files','settings')),
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at bigint      not null,               -- client edit time, ms
  deleted    boolean     not null default false,
  server_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, collection, id)
);
-- Brings a table created by an earlier version up to date.
alter table public.records drop constraint if exists records_collection_check;
alter table public.records add constraint records_collection_check check (collection in ('trades','accounts','strategies','plans','mistakes','routines','checkins','reviews','lessons','payouts','shots','backtests','tplan','files','settings'));
create index if not exists records_pull on public.records (user_id, server_at);

-- Last edit wins: an older edit arriving late never overwrites a newer one.
create or replace function public.records_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.server_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_guard on public.records;
create trigger records_guard before insert or update on public.records
  for each row execute function public.records_guard();

alter table public.records enable row level security;
drop policy if exists "own rows" on public.records;
create policy "own rows" on public.records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;
