-- BBBWP0.5: private, revocable, opt-in calendar subscriptions.
create table if not exists public.calendar_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.calendar_subscriptions enable row level security;
-- No direct client policies: management and feed access are validated in the Edge Function.
revoke all on table public.calendar_subscriptions from anon, authenticated;
comment on table public.calendar_subscriptions is 'Only SHA-256 hashes of calendar feed bearer tokens; no raw subscription secrets stored.';
