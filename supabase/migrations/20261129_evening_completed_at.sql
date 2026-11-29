-- Daytime supplement ticks share the evening check-in row; only saving the check-in marks it finished.
alter table public.evening_checkins add column if not exists completed_at timestamptz;
update public.evening_checkins set completed_at = updated_at where completed_at is null;
