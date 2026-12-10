-- Nutrition phases: a block of deficit, maintenance or surplus eating, with an optional planned end, goal weight
-- and target weekly rate (% of bodyweight). Macros stay in nutrition_targets and are matched to a phase by date.
create table if not exists public.phases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('deficit', 'maintenance', 'surplus')),
  started_on date not null,
  planned_end date,
  ended_on date,
  goal_weight_kg numeric(5,2) check (goal_weight_kg is null or goal_weight_kg between 30 and 300),
  rate_lo numeric(4,2),
  rate_hi numeric(4,2),
  note text,
  created_at timestamptz not null default now(),
  check (planned_end is null or planned_end > started_on),
  check (ended_on is null or ended_on >= started_on),
  check (rate_lo is null or rate_hi is null or rate_lo <= rate_hi)
);
alter table public.phases enable row level security;
create policy "own phases" on public.phases for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create index if not exists phases_user_idx on public.phases(user_id, started_on desc);

-- The cut already under way: deficit since 2 Nov 2026 (the 1,820 kcal targets)
insert into public.phases (user_id, kind, started_on, rate_lo, rate_hi)
select id, 'deficit', date '2026-11-02', -1, -0.5 from auth.users
where not exists (select 1 from public.phases);
