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

-- Only for this package, after disabling jobs and independently reviewing drift.
-- Transactional. Unknown dependencies abort rollback; never use CASCADE or DROP OWNED.
BEGIN;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_stat_activity WHERE usename IN ('visiontech_backup_reader','visiontech_backup_reference'))
 THEN RAISE EXCEPTION 'Stop backup sessions and retry'; END IF;
 IF to_regrole('visiontech_backup_reference') IS NULL OR to_regrole('visiontech_backup_reader') IS NULL
 OR to_regnamespace('vt_backup_private') IS NULL THEN RAISE EXCEPTION 'Unexpected installation state'; END IF;
END $$;
ALTER ROLE visiontech_backup_reader NOLOGIN;
ALTER ROLE visiontech_backup_reference NOLOGIN;
DROP POLICY vt_backup_full_read ON public.products;
DROP POLICY vt_backup_full_read ON public.profiles;
DROP POLICY vt_backup_full_read ON public.enquiries;
DROP POLICY vt_backup_full_read ON public.enquiry_notes;
DROP POLICY vt_backup_full_read ON public.admin_activity;
DROP POLICY vt_backup_full_read ON public.admin_notifications;
DROP POLICY vt_backup_full_read ON public.email_outbox;
DROP POLICY vt_backup_full_read ON public.notification_delivery;
DROP POLICY vt_backup_full_read ON public.product_media;
DROP POLICY vt_backup_full_read ON public.service_content;
DROP POLICY vt_backup_full_read ON public.site_settings;
DROP POLICY vt_backup_full_read ON public.submission_rate_limits;
DROP POLICY IF EXISTS vt_backup_full_read ON supabase_migrations.schema_migrations;
DROP POLICY vt_backup_bucket_read ON storage.buckets;
DROP POLICY vt_backup_bucket_boundary ON storage.buckets;
DROP POLICY vt_backup_object_read ON storage.objects;
DROP POLICY vt_backup_object_boundary ON storage.objects;
DROP VIEW vt_backup_private.buckets,vt_backup_private.objects RESTRICT;
DROP SCHEMA vt_backup_private RESTRICT;
REVOKE SELECT (id,name,public,file_size_limit,allowed_mime_types) ON storage.buckets FROM visiontech_backup_reader;
REVOKE SELECT (bucket_id,name,metadata,version,owner_id,user_metadata) ON storage.objects FROM visiontech_backup_reader;
REVOKE SELECT ON TABLE public.products,public.profiles,public.enquiries,public.enquiry_notes,public.admin_activity,public.admin_notifications,public.email_outbox,public.notification_delivery,public.product_media,public.service_content,public.site_settings,public.submission_rate_limits,supabase_migrations.schema_migrations
 FROM visiontech_backup_reader,visiontech_backup_reference;
REVOKE SELECT ON SEQUENCE public.enquiry_number_seq FROM visiontech_backup_reader,visiontech_backup_reference;
REVOKE USAGE ON SCHEMA public,supabase_migrations FROM visiontech_backup_reader,visiontech_backup_reference;
REVOKE USAGE ON SCHEMA storage FROM visiontech_backup_reader;
REVOKE CONNECT ON DATABASE postgres FROM visiontech_backup_reader,visiontech_backup_reference;
DROP ROLE visiontech_backup_reader,visiontech_backup_reference;
COMMIT;
