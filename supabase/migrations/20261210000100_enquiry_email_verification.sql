-- Reviewed together with the API. Apply to an approved staging target only.
create schema vt_verification;
revoke all on schema vt_verification from public, anon, authenticated, service_role;

create table vt_verification.enquiry_email_challenges (
  request_id uuid primary key,
  email_tag text not null,
  proof text not null,
  issued_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  receipt jsonb
);
create index enquiry_challenge_email_time on vt_verification.enquiry_email_challenges(email_tag, issued_at desc);
create index enquiry_challenge_expiry on vt_verification.enquiry_email_challenges(issued_at);
alter table vt_verification.enquiry_email_challenges enable row level security;
revoke all on vt_verification.enquiry_email_challenges from public, anon, authenticated, service_role;

create function public.issue_enquiry_challenge(p_id uuid, p_email_tag text, p_ip_tag text, p_proof text)
returns text language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  t timestamptz := clock_timestamp();
  hits integer;
  existing vt_verification.enquiry_email_challenges;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Forbidden'; end if;
  if p_id is null or coalesce(p_email_tag,'') !~ '^[a-f0-9]{64}$'
    or coalesce(p_ip_tag,'') !~ '^[a-f0-9]{64}$' or coalesce(p_proof,'') !~ '^[a-f0-9]{64}$'
    then raise exception 'Invalid challenge'; end if;

  -- Serialize first requests as well as resends, including concurrent requests with new IDs.
  perform pg_advisory_xact_lock(hashtextextended(p_email_tag, 771));
  delete from vt_verification.enquiry_email_challenges where issued_at < t - interval '24 hours';
  select * into existing from vt_verification.enquiry_email_challenges where request_id=p_id for update;
  if existing.email_tag is distinct from p_email_tag and existing.request_id is not null
    or existing.receipt is not null or exists (select 1 from public.enquiries where idempotency_key=p_id)
    then return 'unavailable'; end if;
  if exists (select 1 from vt_verification.enquiry_email_challenges where email_tag=p_email_tag
             and issued_at > t - interval '60 seconds') then return 'limited'; end if;

  -- Domain-separated HMAC tags distinguish OTP buckets from the submission limiter.
  delete from public.submission_rate_limits where window_start < t - interval '2 days';
  insert into public.submission_rate_limits(bucket_key,window_start,hit_count)
    values (p_ip_tag,date_trunc('hour',t),1)
    on conflict (bucket_key,window_start) do update set hit_count=least(21,public.submission_rate_limits.hit_count+1)
    returning hit_count into hits;
  if hits > 20 then return 'limited'; end if;
  insert into public.submission_rate_limits(bucket_key,window_start,hit_count)
    values (p_email_tag,date_trunc('hour',t),1)
    on conflict (bucket_key,window_start) do update set hit_count=least(6,public.submission_rate_limits.hit_count+1)
    returning hit_count into hits;
  if hits > 5 then return 'limited'; end if;

  insert into vt_verification.enquiry_email_challenges(request_id,email_tag,proof,issued_at)
    values(p_id,p_email_tag,p_proof,t)
    on conflict(request_id) do update set proof=excluded.proof, issued_at=t, attempts=0
    where enquiry_email_challenges.email_tag=p_email_tag and enquiry_email_challenges.receipt is null;
  if not found then return 'unavailable'; end if;
  return 'issued';
end $$;

create function public.verify_enquiry_challenge(p_payload jsonb, p_idempotency_key uuid, p_rate_hash text, p_proof text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  challenge vt_verification.enquiry_email_challenges;
  saved_receipt jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Forbidden'; end if;
  if coalesce(btrim(p_payload->>'email'),'') = '' then raise exception 'Invalid email'; end if;
  select * into challenge from vt_verification.enquiry_email_challenges where request_id=p_idempotency_key for update;
  if not found or challenge.issued_at <= clock_timestamp()-interval '10 minutes' or challenge.attempts >= 5
    then return '{"verified":false}'::jsonb; end if;
  if challenge.proof is distinct from p_proof then
    update vt_verification.enquiry_email_challenges set attempts=attempts+1 where request_id=p_idempotency_key;
    return '{"verified":false}'::jsonb;
  end if;
  if challenge.receipt is not null then return challenge.receipt || '{"duplicate":true}'::jsonb; end if;
  saved_receipt := public.submit_public_enquiry(p_payload,p_idempotency_key,p_rate_hash);
  update vt_verification.enquiry_email_challenges set receipt=saved_receipt where request_id=p_idempotency_key;
  return saved_receipt;
end $$;

-- Only the verified definer wrapper can call the original persistence implementation.
revoke execute on function public.submit_public_enquiry(jsonb,uuid,text) from public, anon, authenticated, service_role;
revoke all on function public.issue_enquiry_challenge(uuid,text,text,text),
  public.verify_enquiry_challenge(jsonb,uuid,text,text) from public, anon, authenticated;
grant execute on function public.issue_enquiry_challenge(uuid,text,text,text),
  public.verify_enquiry_challenge(jsonb,uuid,text,text) to service_role;
