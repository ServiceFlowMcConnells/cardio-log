-- "Ease back in": a manually started comeback after a break or illness. The next `sessions` workouts after
-- started_at follow a ramp of lighter loads and capped effort, and are left out of progression.
create table if not exists public.comebacks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  sessions smallint not null check (sessions between 1 and 8),
  break_days smallint,
  reason text,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.comebacks enable row level security;
create policy "own comebacks" on public.comebacks for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create index if not exists comebacks_user_idx on public.comebacks(user_id, started_at desc);
