-- Which number the workout logger shows under an exercise's sets: best e1RM vs last time, or total volume vs last time
alter table public.exercises add column if not exists progress_stat text not null default 'e1rm' check (progress_stat in ('e1rm', 'volume'));
