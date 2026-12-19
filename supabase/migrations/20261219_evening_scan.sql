-- Evening scan (reintroduced): energy and hunger join stress and day rating (all 1–5). gratitude[1] holds the
-- optional "one good thing"; note stays optional. Old check-ins keep their stress, day rating and screens.
alter table public.evening_checkins add column if not exists energy smallint check (energy between 1 and 5);
alter table public.evening_checkins add column if not exists hunger smallint check (hunger between 1 and 5);
