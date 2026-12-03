-- Timed conditioning: rounds (optionally time-capped), EMOM and AMRAP; per-side exercises for single-bell work;
-- each workout's result (rounds, missed minutes, extra reps, bell) kept for tracking.
alter table public.workout_templates
  add column if not exists format text not null default 'rounds' check (format in ('rounds','emom','amrap')),
  add column if not exists time_cap_min smallint check (time_cap_min between 1 and 120),
  add column if not exists interval_sec smallint check (interval_sec between 15 and 600),
  add column if not exists alternate_sides boolean not null default false,
  add column if not exists bell_kg numeric(5,2);
alter table public.template_exercises add column if not exists per_side boolean not null default false;
alter table public.workouts add column if not exists circuit_result jsonb;
