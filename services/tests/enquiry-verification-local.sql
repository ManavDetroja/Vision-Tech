\set ON_ERROR_STOP on
begin;
do $$ begin
  if current_database() <> 'vt_master_otp_test' or inet_server_addr() <> '127.0.0.1'::inet then
    raise exception 'Run only in a disposable loopback vt_master_otp_test database';
  end if;
  if exists(select 1 from public.enquiries) then raise exception 'Expected an empty fixture'; end if;
end $$;

create function pg_temp.check_result(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL %',label; end if;
  raise notice 'PASS %',label;
end $$;
select pg_temp.check_result(not has_function_privilege('service_role','public.submit_public_enquiry(jsonb,uuid,text)','execute'), 'legacy admission is unavailable');
select pg_temp.check_result(not has_function_privilege('anon','public.issue_enquiry_challenge(uuid,text,text,text)','execute')
  and not has_function_privilege('authenticated','public.verify_enquiry_challenge(jsonb,uuid,text,text)','execute'), 'direct client RPC access denied');
select pg_temp.check_result(not has_table_privilege('authenticated','vt_verification.enquiry_email_challenges','select')
  and not has_table_privilege('anon','vt_verification.enquiry_email_challenges','select'), 'OTP proofs inaccessible to clients');
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
\set id '10000000-0000-4000-8000-000000000020'
\set id2 '10000000-0000-4000-8000-000000000021'
\set body '{"name":"Synthetic QA","phone":"+15555550101","email":"qa@example.invalid","message":"Synthetic enquiry in a disposable local database.","enquiryType":"general","consent":true}'
select pg_temp.check_result(public.verify_enquiry_challenge(:'body',:'id',repeat('a',64),repeat('b',64))='{"verified":false}', 'missing challenge rejected');
select pg_temp.check_result(public.issue_enquiry_challenge(:'id',repeat('c',64),repeat('d',64),repeat('b',64))='issued','first challenge issued');
select pg_temp.check_result(public.issue_enquiry_challenge(:'id2',repeat('c',64),repeat('d',64),repeat('f',64))='limited','cooldown spans request IDs');
select pg_temp.check_result(public.verify_enquiry_challenge(:'body',:'id',repeat('a',64),repeat('e',64))='{"verified":false}', 'wrong proof denied');
select pg_temp.check_result((public.verify_enquiry_challenge(:'body',:'id',repeat('a',64),repeat('b',64))->>'accepted')::boolean,'verified enquiry accepted');
select pg_temp.check_result((public.verify_enquiry_challenge(:'body',:'id',repeat('a',64),repeat('b',64))->>'duplicate')::boolean,'verified retry returns original receipt');
reset role;
select pg_temp.check_result((select count(*)=1 from public.enquiries) and (select count(*)=1 from public.email_outbox),'one enquiry and one outbox record');
set local role service_role;
select public.issue_enquiry_challenge(:'id2',repeat('0',64),repeat('d',64),repeat('f',64));
select public.verify_enquiry_challenge(:'body',:'id2',repeat('a',64),repeat('e',64)) from generate_series(1,5);
select pg_temp.check_result(public.verify_enquiry_challenge(:'body',:'id2',repeat('a',64),repeat('f',64))='{"verified":false}', 'five wrong guesses lock even correct proof');
reset role;
update vt_verification.enquiry_email_challenges set issued_at=now()-interval '11 minutes',attempts=0 where request_id=:'id2';
set local role service_role;
select pg_temp.check_result(public.verify_enquiry_challenge(:'body',:'id2',repeat('a',64),repeat('f',64))='{"verified":false}', 'expired challenge rejected');
select pg_temp.check_result(public.issue_enquiry_challenge(:'id2',repeat('0',64),repeat('d',64),repeat('9',64))='issued','resend allowed after cooldown');
select pg_temp.check_result(public.verify_enquiry_challenge(:'body',:'id2',repeat('a',64),repeat('f',64))='{"verified":false}', 'resend invalidates previous proof');
reset role;
select pg_temp.check_result((select count(*)=1 from public.enquiries),'denials did not add enquiries');
rollback;
