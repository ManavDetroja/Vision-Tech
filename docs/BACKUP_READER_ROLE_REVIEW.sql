-- Approach B only. Manual design review; use an isolated PG17 clone for rehearsal.
-- Run as one unit. PASSWORD NULL and final ROLLBACK prevent provisioning.
-- Existing policies for clients are preserved. A backup identity can read sensitive
-- business rows: never grant membership in it to authenticator or staff roles.
BEGIN;
DO $preflight$
BEGIN
  IF current_database() <> 'postgres' OR current_setting('server_version_num')::int / 10000 <> 17
     OR to_regrole('visiontech_backup_reader') IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected database, major version or pre-existing reader';
  END IF;
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity AND NOT c.relispartition
        AND c.relname IN ('products', 'profiles', 'enquiries', 'enquiry_notes', 'admin_activity', 'admin_notifications', 'email_outbox', 'notification_delivery', 'product_media', 'service_content', 'site_settings', 'submission_rate_limits')) <> 12
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND
       ((relkind IN ('p','f','m')) OR (relkind='r' AND relname NOT IN ('products', 'profiles', 'enquiries', 'enquiry_notes', 'admin_activity', 'admin_notifications', 'email_outbox', 'notification_delivery', 'product_media', 'service_content', 'site_settings', 'submission_rate_limits'))
        OR (relkind='S' AND relname <> 'enquiry_number_seq'))) THEN
    RAISE EXCEPTION 'Application data inventory or RLS differs from the reviewed scope';
  END IF;
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL OR EXISTS
     (SELECT FROM pg_class WHERE relnamespace='supabase_migrations'::regnamespace
       AND relkind IN ('r','p','f','m','S') AND
       (relname <> 'schema_migrations' OR relkind <> 'r' OR relispartition)) THEN
    RAISE EXCEPTION 'Inventory the entire hosted ledger before extending the allowlist';
  END IF;
  IF (SELECT count(*) FROM pg_class WHERE relnamespace='storage'::regnamespace
        AND relname IN ('buckets','objects') AND relkind='r' AND relrowsecurity) <> 2 THEN
    RAISE EXCEPTION 'Managed Storage tables need verified existing RLS; do not enable it here';
  END IF;
END
$preflight$;

CREATE ROLE visiontech_backup_reader LOGIN PASSWORD NULL NOINHERIT NOSUPERUSER
  NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE visiontech_backup_reader SET default_transaction_read_only=on;
ALTER ROLE visiontech_backup_reader SET row_security=on;
GRANT CONNECT ON DATABASE postgres TO visiontech_backup_reader;
GRANT USAGE ON SCHEMA public,supabase_migrations,storage TO visiontech_backup_reader;
GRANT SELECT ON TABLE
  public.products,
  public.profiles,
  public.enquiries,
  public.enquiry_notes,
  public.admin_activity,
  public.admin_notifications,
  public.email_outbox,
  public.notification_delivery,
  public.product_media,
  public.service_content,
  public.site_settings,
  public.submission_rate_limits,
  supabase_migrations.schema_migrations TO visiontech_backup_reader;
GRANT SELECT ON SEQUENCE public.enquiry_number_seq TO visiontech_backup_reader;

CREATE POLICY vt_backup_full_read ON public.products FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.profiles FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.enquiries FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.enquiry_notes FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.admin_activity FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.admin_notifications FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.email_outbox FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.notification_delivery FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.product_media FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.service_content FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.site_settings FOR SELECT TO visiontech_backup_reader USING (true);
CREATE POLICY vt_backup_full_read ON public.submission_rate_limits FOR SELECT TO visiontech_backup_reader USING (true);
-- Only necessary when the managed ledger already uses RLS.
DO $ledger$
BEGIN
  IF (SELECT relrowsecurity FROM pg_class WHERE oid='supabase_migrations.schema_migrations'::regclass) THEN
    CREATE POLICY vt_backup_full_read ON supabase_migrations.schema_migrations
      FOR SELECT TO visiontech_backup_reader USING (true);
  END IF;
END
$ledger$;

-- Explicit metadata contract. Never select whole rows in the redesigned worker.
GRANT SELECT (id,name,public,file_size_limit,allowed_mime_types)
  ON storage.buckets TO visiontech_backup_reader;
GRANT SELECT (bucket_id,name,metadata,version,owner_id,user_metadata)
  ON storage.objects TO visiontech_backup_reader;
CREATE POLICY vt_backup_bucket_read ON storage.buckets FOR SELECT TO visiontech_backup_reader
  USING (id='visiontech-product-media');
CREATE POLICY vt_backup_bucket_boundary ON storage.buckets AS RESTRICTIVE FOR SELECT TO visiontech_backup_reader
  USING (id='visiontech-product-media');
CREATE POLICY vt_backup_object_read ON storage.objects FOR SELECT TO visiontech_backup_reader
  USING (bucket_id='visiontech-product-media');
CREATE POLICY vt_backup_object_boundary ON storage.objects AS RESTRICTIVE FOR SELECT TO visiontech_backup_reader
  USING (bucket_id='visiontech-product-media');

-- No Auth schema grant: change the source trigger lookup to a pg_catalog join.
-- No default grants. PUBLIC privileges cannot be removed from one login with REVOKE.
-- Check actual grants, policies, memberships and callable definer functions separately.
ROLLBACK;

