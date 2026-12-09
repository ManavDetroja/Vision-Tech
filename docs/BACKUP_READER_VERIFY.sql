-- Owner review only. Read-only catalog queries; no password catalogs or customer data.
-- Run on the owner-confirmed project. With no role, ACL checks return NULL / no rows.
-- A role name present in the catalog is not evidence that a dump is complete.
BEGIN READ ONLY;
SELECT current_database() AS database_name, current_user AS inspecting_role,
       to_regrole('visiontech_backup_reader') IS NOT NULL AS reader_exists;

SELECT rolname, rolcanlogin, rolinherit, rolsuper, rolbypassrls, rolcreatedb,
       rolcreaterole, rolreplication,
       has_database_privilege(oid,current_database(),'CONNECT') AS db_connect,
       has_database_privilege(oid,current_database(),'CREATE') AS db_create,
       has_database_privilege(oid,current_database(),'TEMP') AS db_temp
FROM pg_roles WHERE rolname='visiontech_backup_reader';

-- Includes indirect memberships, even those not inherited automatically.
SELECT other.rolname, pg_has_role(reader.oid,other.oid,'USAGE') AS usable_now,
       pg_has_role(reader.oid,other.oid,'SET') AS can_set_role
FROM pg_roles reader CROSS JOIN pg_roles other
WHERE reader.rolname='visiontech_backup_reader' AND reader.oid<>other.oid
  AND pg_has_role(reader.oid,other.oid,'MEMBER');

-- Which other principals could acquire the reader's visibility? Include indirect paths.
-- Review creator administration separately; no application or authenticator membership.
SELECT member.rolname AS principal, pg_has_role(member.oid,reader.oid,'USAGE') AS usable_now,
       pg_has_role(member.oid,reader.oid,'SET') AS can_set_reader
FROM pg_roles reader CROSS JOIN pg_roles member
WHERE reader.rolname='visiontech_backup_reader' AND member.oid<>reader.oid
  AND NOT member.rolsuper AND pg_has_role(member.oid,reader.oid,'MEMBER');

-- Include PUBLIC and inherited privileges, also on schemas beyond the dump.
WITH r AS (SELECT to_regrole('visiontech_backup_reader')::oid id)
SELECT nspname, has_schema_privilege(r.id,n.oid,'USAGE') AS usage,
       has_schema_privilege(r.id,n.oid,'CREATE') AS can_create
FROM pg_namespace n CROSS JOIN r WHERE nspname !~ '^pg_(temp|toast)' ORDER BY 1;

WITH r AS (SELECT to_regrole('visiontech_backup_reader')::oid id)
SELECT n.nspname,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,
       pg_get_userbyid(c.relowner) AS owner, has_table_privilege(r.id,c.oid,'SELECT') AS full_select_acl,
       has_any_column_privilege(r.id,c.oid,'SELECT') AS any_column_select,
       has_any_column_privilege(r.id,c.oid,'INSERT,UPDATE,REFERENCES') AS column_write_or_references,
       has_table_privilege(r.id,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AS any_table_control
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN r
WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_(temp|toast)'
  AND c.relkind IN ('r','p','v','m','f') ORDER BY 1,2;

WITH r AS (SELECT to_regrole('visiontech_backup_reader')::oid id)
SELECT n.nspname,c.relname, has_sequence_privilege(r.id,c.oid,'SELECT') AS read_state,
       has_sequence_privilege(r.id,c.oid,'USAGE,UPDATE') AS can_advance_or_set
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN r
WHERE c.relkind='S' ORDER BY 1,2;

SELECT schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname IN ('public','storage','supabase_migrations') ORDER BY 1,2,3;

-- Inspect object ownership (including shared objects) and executable application
-- and managed-schema routines. A SECURITY DEFINER write path can defeat table ACLs.
SELECT dbid,classid::regclass,objid FROM pg_shdepend
WHERE refclassid='pg_authid'::regclass AND refobjid=to_regrole('visiontech_backup_reader') AND deptype='o';
WITH r AS (SELECT to_regrole('visiontech_backup_reader')::oid id)
SELECT n.nspname,p.oid::regprocedure,p.prosecdef,pg_get_userbyid(p.proowner) AS owner
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN r
WHERE (p.prosecdef OR n.nspname NOT IN ('pg_catalog','information_schema'))
  AND has_schema_privilege(r.id,n.oid,'USAGE') AND has_function_privilege(r.id,p.oid,'EXECUTE')
ORDER BY 1,2;
SELECT pg_get_userbyid(defaclrole),defaclnamespace,defaclobjtype,defaclacl FROM pg_default_acl;
ROLLBACK;

-- Approach B supplemental checks. Execute the owner catalog section above first.
-- Section 2. Connect to the disposable clone directly as the actual reader after
-- separately approved provisioning. A rollback-only DDL preview leaves no role.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL row_security=on;
DO $identity$
BEGIN
 IF session_user <> 'visiontech_backup_reader' OR current_user <> session_user THEN
   RAISE EXCEPTION 'Run reader checks in a separate, directly authenticated session';
 END IF;
END
$identity$;
-- All 12 must exist, have SELECT, active RLS, an applicable full-read policy,
-- and zero effective write permissions. Review other applicable restrictive policies.
WITH expected(name) AS (SELECT unnest(ARRAY['products','profiles','enquiries','enquiry_notes','admin_activity','admin_notifications','email_outbox','notification_delivery','product_media','service_content','site_settings','submission_rate_limits']))
SELECT e.name, c.oid IS NOT NULL AS present,
       has_table_privilege(current_user,c.oid,'SELECT') AS can_select,
       row_security_active(c.oid) AS rls_active,
       has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')
       OR has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN') AS can_modify
FROM expected e LEFT JOIN pg_class c ON c.relnamespace='public'::regnamespace AND c.relname=e.name
ORDER BY 1;

SELECT last_value,is_called FROM public.enquiry_number_seq;
SELECT has_sequence_privilege(current_user,'public.enquiry_number_seq','USAGE,UPDATE') AS can_advance_or_set;
SELECT count(*) AS ledger_rows, array_agg(version ORDER BY version) AS versions
FROM supabase_migrations.schema_migrations;

SELECT id,name,public,file_size_limit,allowed_mime_types FROM storage.buckets;
SELECT bucket_id,count(*) FROM storage.objects GROUP BY bucket_id;
-- Confirm forbidden columns are inaccessible and the whole-table ACL is absent.
SELECT c.relname,a.attname,has_column_privilege(current_user,c.oid,a.attnum,'SELECT') AS readable
FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
WHERE c.relnamespace='storage'::regnamespace AND c.relname IN ('buckets','objects')
AND a.attnum>0 AND NOT a.attisdropped ORDER BY 1,2;
ROLLBACK;

-- Section 3. DISPOSABLE CLONE ONLY. Run separately, from the same real login.
-- This is an actual denial probe. Require a synthetic clone named vt_backup_acl_drill.
-- Do not rename a hosted database to satisfy this guard. Use an existing disposable
-- cluster with that database name. Business fixtures, no external triggers/outbox workers.
BEGIN READ WRITE;
SET LOCAL row_security=on;
DO $denials$
DECLARE
  rel regclass;
  col name;
  attempted text;
BEGIN
  IF current_database()<>'vt_backup_acl_drill' OR session_user<>'visiontech_backup_reader'
     OR current_user<>session_user OR current_setting('transaction_read_only')<>'off' THEN
    RAISE EXCEPTION 'Disposable named clone and authenticated reader required';
  END IF;
  FOREACH rel IN ARRAY ARRAY['public.products'::regclass,
        'public.profiles'::regclass,
        'public.enquiries'::regclass,
        'public.enquiry_notes'::regclass,
        'public.admin_activity'::regclass,
        'public.admin_notifications'::regclass,
        'public.email_outbox'::regclass,
        'public.notification_delivery'::regclass,
        'public.product_media'::regclass,
        'public.service_content'::regclass,
        'public.site_settings'::regclass,
        'public.submission_rate_limits'::regclass,
        'supabase_migrations.schema_migrations'::regclass,
        'storage.buckets'::regclass,
        'storage.objects'::regclass] LOOP
    SELECT attname INTO STRICT col FROM pg_attribute
      WHERE attrelid=rel AND attnum>0 AND NOT attisdropped AND attgenerated='' AND attidentity=''
      AND has_column_privilege(current_user,rel,attnum,'SELECT') ORDER BY attnum LIMIT 1;
    FOREACH attempted IN ARRAY ARRAY[
      format('INSERT INTO %s (%I) SELECT %I FROM %s WHERE false',rel,col,col,rel),
      format('UPDATE %s SET %I=%I WHERE false',rel,col,col),
      format('DELETE FROM %s WHERE false',rel)] LOOP
      BEGIN
        EXECUTE attempted;
        RAISE EXCEPTION 'FAIL: operation unexpectedly authorized on %',rel;
      EXCEPTION WHEN insufficient_privilege THEN
        NULL; -- Only SQLSTATE 42501 is accepted. The ACL matrix must also pass.
      END;
    END LOOP;
  END LOOP;
END
$denials$;
ROLLBACK;

