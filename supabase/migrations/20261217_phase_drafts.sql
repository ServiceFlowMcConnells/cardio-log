-- Phase roadmap: what-if phases planned after the current one. Drafts only: nothing here changes your phases,
-- macros or the coach until you start one (which creates a real phase and removes the draft).
create table if not exists public.phase_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  position smallint not null default 0,
  kind text not null check (kind in ('deficit', 'maintenance', 'surplus')),
  weeks smallint not null check (weeks between 1 and 52),
  rate_lo numeric(4,2) check (rate_lo between -3 and 3),
  rate_hi numeric(4,2) check (rate_hi between -3 and 3),
  note text,
  created_at timestamptz not null default now(),
  check (rate_lo is null or rate_hi is null or rate_lo <= rate_hi)
);
create index if not exists phase_drafts_user on public.phase_drafts (user_id, position);
alter table public.phase_drafts enable row level security;
create policy "own phase drafts" on public.phase_drafts for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
