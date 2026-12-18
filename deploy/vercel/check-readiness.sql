-- Read-only. Select this first statement in the intended Supabase project's SQL Editor.
-- This works even before the application schema has been provisioned.
with tables(name) as (values
  ('profiles'),('enquiries'),('admin_activity'),('enquiry_notes'),
  ('admin_notifications'),('visiontech_admin_sessions')
), functions(signature) as (values
  ('public.submit_public_enquiry(jsonb,uuid,text)'),
  ('public.record_own_login()'),('public.admin_dashboard_stats()'),
  ('public.admin_update_enquiry_status(uuid,text)'),('public.public_contact_settings()')
)
select
  to_regclass('supabase_migrations.schema_migrations') is not null as has_ledger,
  (select jsonb_object_agg(t.name, case when c.oid is null then 'missing'
     when c.relrowsecurity then 'RLS' else 'RLS OFF' end)
   from tables t left join pg_class c on c.oid=to_regclass('public.' || t.name)) as public_tables,
  (select jsonb_object_agg(signature, case when to_regprocedure(signature) is null then to_jsonb('missing'::text)
    else jsonb_build_object(
      'anon',has_function_privilege('anon',to_regprocedure(signature),'execute'),
      'authenticated',has_function_privilege('authenticated',to_regprocedure(signature),'execute'),
      'service_role',has_function_privilege('service_role',to_regprocedure(signature),'execute')) end)
    from functions) as rpc_execute,
  (select rolbypassrls from pg_roles where rolname='service_role') as service_bypasses_rls;

-- Select only this second statement if profiles exists. It returns an aggregate only.
select count(*) as active_confirmed_admins
from public.profiles p join auth.users u on u.id=p.id
where p.role in ('ADMIN','SUPER_ADMIN') and p.account_state='ACTIVE'
  and u.email_confirmed_at is not null and u.deleted_at is null
  and (u.banned_until is null or u.banned_until < now());

-- Select only this third statement when has_ledger is true.
select version from supabase_migrations.schema_migrations order by version;
