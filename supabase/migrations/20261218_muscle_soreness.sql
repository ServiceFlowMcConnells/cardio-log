-- Pre-workout muscle check: how each muscle a session trains feels before you start (per day).
create table if not exists public.muscle_soreness (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  muscle text not null,
  level text not null check (level in ('fresh', 'normal', 'sore', 'very_sore')),
  template_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, day, muscle)
);
alter table public.muscle_soreness enable row level security;
create policy "own muscle soreness" on public.muscle_soreness for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
