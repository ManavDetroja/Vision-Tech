-- Disposable local Supabase only, after separate authorization to test the migration.
-- No permanent users or fixture rows. Existing 003 covers SUPER_ADMIN management.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(15);

select extensions.ok(
  (select count(*) = 2 from pg_catalog.pg_proc
   where oid in ('public.admin_add_enquiry_note(uuid,text)'::regprocedure,
                 'public.admin_set_staff(uuid,uuid,text,text,text,text)'::regprocedure)
     and proowner = 'postgres'::regrole and prosecdef
     and proconfig @> array['search_path=pg_catalog, public, auth, pg_temp']),
  'both RPCs retain the reviewed owner, definer mode and search path');

select extensions.ok(
  has_function_privilege('authenticated','public.admin_add_enquiry_note(uuid,text)','EXECUTE')
  and has_function_privilege('service_role','public.admin_add_enquiry_note(uuid,text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_add_enquiry_note(uuid,text)','EXECUTE'),
  'note RPC effective grants match the reviewed application roles');

select extensions.ok(
  has_function_privilege('service_role','public.admin_set_staff(uuid,uuid,text,text,text,text)','EXECUTE')
  and not has_function_privilege('authenticated','public.admin_set_staff(uuid,uuid,text,text,text,text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_set_staff(uuid,uuid,text,text,text,text)','EXECUTE'),
  'staff RPC is service-only among the application roles');

-- A duplicate UUID aborts the fixture setup before any existing row can be edited.
insert into auth.users(id,email) values
 ('db090000-0000-4000-8000-000000000001','lock-manager@example.invalid'),
 ('db090000-0000-4000-8000-000000000002','lock-staff@example.invalid');
update public.profiles set account_state='ACTIVE', role='ADMIN'
 where id='db090000-0000-4000-8000-000000000001';
update public.profiles set account_state='ACTIVE'
 where id='db090000-0000-4000-8000-000000000002';
insert into public.enquiries(id,enquiry_code,idempotency_key,customer_name,customer_email,customer_phone,
                            enquiry_type,customer_message,consented_at,assigned_to)
values ('db090000-0000-4000-8000-000000000003','VT-LOCK-FIXTURE',gen_random_uuid(),
        'Lock fixture','','2025550147','GENERAL_ENQUIRY','Synthetic note authorization fixture',now(),
        'db090000-0000-4000-8000-000000000002');

set local role authenticated;
set local request.jwt.claim.sub = 'db090000-0000-4000-8000-000000000002';
select extensions.lives_ok($$select public.admin_add_enquiry_note('db090000-0000-4000-8000-000000000003','  fixture note  ')$$,
  'assigned active staff may add a note');
select extensions.throws_ok($$select public.admin_add_enquiry_note('db090000-0000-4000-8000-000000000003',' ')$$,
  'P0001',null,'blank notes are rejected');
select extensions.throws_ok($$select public.admin_add_enquiry_note(null,'fixture')$$,
  'P0001','Forbidden','missing enquiry is indistinguishable from unassigned for STAFF');

reset role;
update public.enquiries set assigned_to=null where id='db090000-0000-4000-8000-000000000003';
set local role authenticated;
select extensions.throws_ok($$select public.admin_add_enquiry_note('db090000-0000-4000-8000-000000000003','former assignee')$$,
  'P0001','Forbidden','former assignee cannot append a note');
set local request.jwt.claim.sub = 'db090000-0000-4000-8000-000000000001';
select extensions.lives_ok($$select public.admin_add_enquiry_note('db090000-0000-4000-8000-000000000003','manager note')$$,
  'active manager may add a note without assignment');

set local role service_role;
select extensions.throws_ok($$select public.admin_set_staff('db090000-0000-4000-8000-000000000001','db090000-0000-4000-8000-000000000002',null,'ACTIVE','Test User','test@example.invalid')$$,
  'P0001','Invalid staff settings','null role rejected by validation');
select extensions.throws_ok($$select public.admin_set_staff('db090000-0000-4000-8000-000000000001','db090000-0000-4000-8000-000000000002','STAFF',null,'Test User','test@example.invalid')$$,
  'P0001','Invalid staff settings','null state rejected by validation');
select extensions.lives_ok($$select public.admin_set_staff('db090000-0000-4000-8000-000000000001','db090000-0000-4000-8000-000000000002','STAFF','DISABLED','Test User','test@example.invalid')$$,
  'active manager may disable STAFF');
reset role;
update public.profiles set account_state='DISABLED' where id='db090000-0000-4000-8000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.admin_add_enquiry_note('db090000-0000-4000-8000-000000000003','disabled manager')$$,
  'P0001','Forbidden','disabled manager cannot append a note');
set local role service_role;
select extensions.throws_ok($$select public.admin_set_staff('db090000-0000-4000-8000-000000000001','db090000-0000-4000-8000-000000000002','STAFF','ACTIVE','Test User','test@example.invalid')$$,
  'P0001','Forbidden','disabled manager cannot update staff');

reset role;
select extensions.is((select count(*)::integer from public.enquiry_notes n join public.admin_activity a
    on a.entity_id=n.enquiry_id and a.actor_id=n.author_id and a.details->>'noteId'=n.id::text
   where n.enquiry_id='db090000-0000-4000-8000-000000000003' and a.action='ENQUIRY_NOTE_ADDED'
     and n.note in ('fixture note','manager note')),2,'each accepted note has its matching author and audit event');
select extensions.is((select count(*)::integer from public.admin_activity
   where entity_id='db090000-0000-4000-8000-000000000002' and action='STAFF_SETTINGS_CHANGED'),1,
   'only the successful staff mutation was audited');

select * from extensions.finish();
rollback;
