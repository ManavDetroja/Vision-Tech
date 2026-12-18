-- Vercel only. Standalone addition to the reviewed direct-enquiry baseline.
-- The cookie, encryption key, refresh token and customer data never go here.
create table public.visiontech_admin_sessions (
  session_hash text primary key check (session_hash ~ '^[0-9a-f]{64}$'),
  ciphertext text not null check (octet_length(ciphertext) between 48 and 32768),
  expires_at timestamptz not null default (now() + interval '30 minutes')
);
alter table public.visiontech_admin_sessions enable row level security;
revoke all privileges on table public.visiontech_admin_sessions from public, anon, authenticated, service_role;
grant select, insert, delete on table public.visiontech_admin_sessions to service_role;
create index visiontech_admin_sessions_expiry_idx on public.visiontech_admin_sessions (expires_at);
