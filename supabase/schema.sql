-- Session Zero: Supabase schema for character persistence
-- Run this in your Supabase SQL Editor.

create extension if not exists "pgcrypto";

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique,
  dm_username text not null,
  editor_usernames text[] not null default '{}',
  member_usernames text[] not null default '{}',
  allowed_sources text[] default null,
  shared_data jsonb not null default '{}'::jsonb,
  initiative_state jsonb not null default '{"round":1,"activeIndex":0,"combatants":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  campaign_id uuid null references public.campaigns(id) on delete set null,
  editor_usernames text[] not null default '{}',
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists characters_updated_at_idx
  on public.characters (updated_at desc);

-- Optional: automatically keep updated_at current on every update
create or replace function public.set_characters_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_characters_updated_at on public.characters;
create trigger trg_characters_updated_at
before update on public.characters
for each row
execute function public.set_characters_updated_at();

-- For a private personal instance using the anon key without Supabase Auth,
-- either keep RLS disabled on this table or add policies matching your auth setup.
-- Example permissive policy if RLS is enabled on a private personal deployment:
-- alter table public.characters enable row level security;
-- create policy "Allow personal CRUD" on public.characters for all using (true) with check (true);
