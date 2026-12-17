-- Roadmap phases get real dates: length in days (start follows the phase before; end = start + days - 1).
alter table public.phase_drafts add column if not exists days smallint check (days between 1 and 371);
update public.phase_drafts set days = weeks * 7 where days is null;
alter table public.phase_drafts alter column days set not null;
alter table public.phase_drafts alter column weeks drop not null;
