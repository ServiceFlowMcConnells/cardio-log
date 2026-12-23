alter table public.user_settings add column if not exists quote_style text not null default 'stoic' check (quote_style in ('stoic', 'japanese', 'both'));
