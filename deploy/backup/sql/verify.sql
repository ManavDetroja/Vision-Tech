\set ON_ERROR_STOP on
-- psql only. Require direct, verified-TLS staging DNS; no generic SQL Editor session.
\getenv vt_sslmode PGSSLMODE
SELECT :'HOST' = 'db.fszrsispjxunckknphaw.supabase.co' AND :'DBNAME' = 'postgres'
       AND :'vt_sslmode'='verify-full' AND EXISTS (SELECT FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
       AND current_database()='postgres' AND current_setting('server_version_num')::int/10000=17 AS vt_target \gset
\if :vt_target
\else
\warn Unexpected target. Staging connection refused.
SELECT 1/0 AS wrong_target;
\endif

-- Read-only effective-privilege assertions. May also run inside provision.sql.
DO $audit$
DECLARE role_id oid; principal text; rel record; col record;
  app text[] := ARRAY['public.products','public.profiles','public.enquiries','public.enquiry_notes','public.admin_activity','public.admin_notifications','public.email_outbox','public.notification_delivery','public.product_media','public.service_content','public.site_settings','public.submission_rate_limits','supabase_migrations.schema_migrations'];
  private_views text[] := ARRAY['vt_backup_private.buckets','vt_backup_private.objects'];
  relation_name text; expected bool;
BEGIN
 FOREACH principal IN ARRAY ARRAY['visiontech_backup_reader','visiontech_backup_reference'] LOOP
  SELECT oid INTO STRICT role_id FROM pg_catalog.pg_roles WHERE rolname=principal
   AND NOT (rolsuper OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication)
   AND rolbypassrls=(principal='visiontech_backup_reference');
  IF NOT has_database_privilege(role_id,current_database(),'CONNECT')
     OR EXISTS (SELECT FROM pg_database WHERE has_database_privilege(role_id,oid,'CREATE'))
     OR EXISTS (SELECT FROM pg_namespace WHERE nspname !~ '^pg_(temp|toast_temp)' AND has_schema_privilege(role_id,oid,'CREATE'))
     OR EXISTS (SELECT FROM pg_roles r WHERE r.oid<>role_id AND pg_has_role(role_id,r.oid,'MEMBER'))
     OR EXISTS (SELECT FROM pg_roles r WHERE r.oid<>role_id AND NOT r.rolsuper
                AND (pg_has_role(r.oid,role_id,'SET') OR pg_has_role(r.oid,role_id,'USAGE')))
     OR EXISTS (SELECT FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=role_id AND deptype='o')
  THEN RAISE EXCEPTION 'Unsafe role, ownership or membership for %',principal; END IF;
  FOREACH relation_name IN ARRAY app LOOP
   IF NOT has_schema_privilege(role_id,split_part(relation_name,'.',1),'USAGE')
      OR NOT has_table_privilege(role_id,relation_name::regclass,'SELECT') THEN
     RAISE EXCEPTION 'Missing read privilege on %',relation_name; END IF;
   IF (SELECT relrowsecurity FROM pg_class WHERE oid=relation_name::regclass)
       AND NOT EXISTS (SELECT FROM pg_policy WHERE polrelid=relation_name::regclass AND polname='vt_backup_full_read'
          AND polroles=ARRAY[to_regrole('visiontech_backup_reader')::oid] AND polcmd='r' AND polpermissive
          AND pg_get_expr(polqual,polrelid)='true') THEN RAISE EXCEPTION 'Missing reader policy on %',relation_name; END IF;
   IF split_part(relation_name,'.',1)='public' AND NOT (SELECT relrowsecurity FROM pg_class WHERE oid=relation_name::regclass)
   THEN RAISE EXCEPTION 'Application RLS disabled'; END IF;
  END LOOP;
  FOR rel IN SELECT c.oid,c.relkind,n.nspname,c.relname,n.nspname||'.'||c.relname AS fq FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema')
    AND n.nspname !~ '^pg_(toast|temp)' AND c.relkind IN ('r','p','v','f','m','S')
  LOOP
    IF rel.relkind='S' THEN
      IF has_sequence_privilege(role_id,rel.oid,'USAGE,UPDATE') OR
        has_sequence_privilege(role_id,rel.oid,'SELECT') <> (rel.fq='public.enquiry_number_seq')
      THEN RAISE EXCEPTION 'Unexpected sequence ACL on % for %',rel.fq,principal; END IF;
      CONTINUE;
    END IF;
    IF has_any_column_privilege(role_id,rel.oid,'INSERT,UPDATE,REFERENCES')
       OR has_table_privilege(role_id,rel.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
    THEN RAISE EXCEPTION 'Effective write/control grant on % for %',rel.fq,principal; END IF;
    FOR col IN SELECT attname,attnum FROM pg_attribute WHERE attrelid=rel.oid AND attnum>0 AND NOT attisdropped LOOP
      expected := rel.fq=ANY(app) OR (principal='visiontech_backup_reference' AND rel.fq=ANY(private_views))
        OR (principal='visiontech_backup_reader' AND
          ((rel.fq='storage.buckets' AND col.attname IN ('id','name','public','file_size_limit','allowed_mime_types'))
          OR (rel.fq='storage.objects' AND col.attname IN ('bucket_id','name','metadata','version','owner_id','user_metadata'))));
      IF has_column_privilege(role_id,rel.oid,col.attnum,'SELECT') <> expected THEN
        RAISE EXCEPTION 'Unexpected column ACL %.% for %',rel.fq,col.attname,principal; END IF;
    END LOOP;
  END LOOP;
  IF NOT has_sequence_privilege(role_id,'public.enquiry_number_seq','SELECT')
     OR EXISTS (SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE f.prosecdef
       AND has_schema_privilege(role_id,n.oid,'USAGE') AND has_function_privilege(role_id,f.oid,'EXECUTE'))
  THEN RAISE EXCEPTION 'Missing sequence or callable definer routine requires review for %',principal; END IF;
 END LOOP;
 IF NOT has_schema_privilege('visiontech_backup_reference','vt_backup_private','USAGE')
  OR NOT has_schema_privilege('visiontech_backup_reader','storage','USAGE')
  OR (SELECT count(*) FROM pg_class WHERE relnamespace='vt_backup_private'::regnamespace AND relkind='v'
     AND relname IN ('objects','buckets') AND reloptions @> ARRAY['security_barrier=true','security_invoker=false'])<>2
  OR EXISTS (SELECT FROM pg_roles WHERE NOT rolsuper AND rolname IN ('anon','authenticated','service_role','authenticator')
     AND has_schema_privilege(oid,'vt_backup_private','USAGE'))
 THEN RAISE EXCEPTION 'Private projection boundary requires review'; END IF;
 IF EXISTS (SELECT FROM (VALUES
     ('buckets','id','vt_backup_bucket_read','vt_backup_bucket_boundary'),
     ('objects','bucket_id','vt_backup_object_read','vt_backup_object_boundary')
   ) s(tab,col,allow_name,bound_name)
   WHERE NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='storage' AND c.relname=s.tab AND c.relrowsecurity)
     OR (SELECT count(*) FROM pg_policies p WHERE p.schemaname='storage' AND p.tablename=s.tab
         AND p.roles=ARRAY['visiontech_backup_reader']::name[] AND p.cmd='SELECT'
         AND ((p.policyname=s.allow_name AND p.permissive='PERMISSIVE')
           OR (p.policyname=s.bound_name AND p.permissive='RESTRICTIVE'))
         AND p.qual=format('(%I = %L::text)',s.col,'visiontech-product-media'))<>2)
 THEN RAISE EXCEPTION 'Storage reader policies or bucket predicate differ from release'; END IF;
END $audit$;

-- Owner must compare view predicates/owners and applicable permissive/restrictive policies
-- with provision.sql. Catalog output contains schema details only.
SELECT viewname,viewowner,definition FROM pg_views WHERE schemaname='vt_backup_private' ORDER BY 1;
SELECT schemaname,tablename,policyname,roles,permissive,cmd,qual FROM pg_policies
 WHERE schemaname IN ('public','storage','supabase_migrations') ORDER BY 1,2,3;
SELECT rolname,rolcanlogin,rolbypassrls FROM pg_roles WHERE rolname IN ('visiontech_backup_reader','visiontech_backup_reference');
