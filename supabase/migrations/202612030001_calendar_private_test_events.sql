-- Private QA-only events for superadmins. These do not occupy room dates.
create table public.calendar_test_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 practice_date date not null,
 start_time time without time zone not null,
 title text not null check (length(title) between 1 and 100),
 created_at timestamptz not null default now(),
 unique(user_id,practice_date)
);
alter table public.calendar_test_events enable row level security;
revoke all on public.calendar_test_events from anon,authenticated;
comment on table public.calendar_test_events is 'Isolated calendar QA events, never room bookings. Read by secure calendar-feed function only.';
