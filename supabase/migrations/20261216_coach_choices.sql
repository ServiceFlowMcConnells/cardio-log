-- End-of-workout review: what you chose for each exercise's next session (accepted with a nudge, or declined to
-- repeat). Applies only while workout_id is still the latest session with that exercise.
create table if not exists public.coach_choices (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  weight_kg numeric(6,2) not null check (weight_kg >= 0),
  reps smallint[] not null,
  kind text not null check (kind in ('accept', 'decline')),
  suggested text,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);
alter table public.coach_choices enable row level security;
create policy "own coach choices" on public.coach_choices for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
