-- Trenažér No-Limit Hold'em 2.1 – databáze.
-- Spusť jednou v Supabase: SQL Editor → New query → vlož celý soubor → Run.
-- Každý uživatel vidí a mění jen své vlastní záznamy (Row Level Security).

create table if not exists public.hands (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  t bigint not null,
  kind text not null default 'hand',
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists hands_user_t on public.hands (user_id, t);

create table if not exists public.reviews (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.prefs (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.hands enable row level security;
alter table public.reviews enable row level security;
alter table public.prefs enable row level security;

drop policy if exists "own hands" on public.hands;
create policy "own hands" on public.hands for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "own reviews" on public.reviews;
create policy "own reviews" on public.reviews for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "own prefs" on public.prefs;
create policy "own prefs" on public.prefs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.hands, public.reviews, public.prefs to authenticated;
