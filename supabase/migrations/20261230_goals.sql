-- Goals: milestones for a year, tracked from what's already logged. Goals only track; they never change targets.
-- anchor_draft/anchor_edge: a milestone that moves with a roadmap phase (its due date follows that phase's start or end).
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year smallint not null,
  kind text not null check (kind in ('weight', 'bodyfat', 'lift', 'habit', 'check')),
  title text not null check (length(title) between 1 and 120),
  target numeric,
  mode text check (mode in ('hold', 'build')),
  exercise_id uuid references public.exercises(id) on delete set null,
  habit text check (habit in ('strength', 'cardio', 'steps', 'protein', 'water')),
  start_on date not null default current_date,
  start_value numeric,
  due date not null,
  anchor_draft uuid references public.phase_drafts(id) on delete set null,
  anchor_edge text check (anchor_edge in ('start', 'end')),
  headline boolean not null default false,
  done_at date,
  created_at timestamptz not null default now()
);
create index if not exists goals_user_year on public.goals (user_id, year, due);
alter table public.goals enable row level security;
create policy "own goals" on public.goals for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
