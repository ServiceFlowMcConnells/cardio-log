-- Training blocks: a planned run of weeks over a program rotation. Each training week has a target RPE; an
-- optional extra set on main lifts from a given week; an optional deload week at the end (also written to
-- deload_weeks so the coach's deload handling applies). Main lifts can be prescribed by %1RM of a training max.
create table if not exists public.training_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  started_on date not null,
  weeks smallint not null check (weeks between 2 and 12),
  deload boolean not null default true,
  program_id uuid references public.programs(id) on delete set null,
  rpe numeric[] not null,
  extra_set_from smallint,
  lifts jsonb not null default '[]'::jsonb,
  skipped date[] not null default '{}',
  ended_on date,
  created_at timestamptz not null default now(),
  check (array_length(rpe, 1) = weeks),
  check (extra_set_from is null or extra_set_from between 1 and weeks)
);
alter table public.training_blocks enable row level security;
create policy "own blocks" on public.training_blocks for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create index if not exists training_blocks_user_idx on public.training_blocks(user_id, started_on desc);
