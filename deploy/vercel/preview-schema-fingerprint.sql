-- Read-only pre/post comparison for VisionTech-Staging, PostgreSQL 17.
-- Only metadata counts and SHA-256 digests are returned. Compare using the same
-- search_path, PostgreSQL version and role. Sequence values and data are excluded.
-- Event trigger functions such as ensure_rls's rls_auto_enable are platform-specific
-- and must be reviewed separately. See docs/VERCEL_LOGIN_AND_ENQUIRY_REPAIR.md.
with tbl as (
 select c.oid,c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity
 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m','S','f')
), items(grp,ident,obj) as (
 select 'relations',relname::text,jsonb_build_array(relkind,relrowsecurity,relforcerowsecurity) from tbl
 union all
 select 'columns',t.relname||'.'||a.attname,jsonb_build_array(a.attnum,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid))
 from tbl t join pg_attribute a on t.oid=a.attrelid
 left join pg_attrdef d on a.attrelid=d.adrelid and a.attnum=d.adnum where not a.attisdropped and a.attnum>0
 union all
 select 'constraints',t.relname||'.'||c.conname,jsonb_build_array(pg_get_constraintdef(c.oid),convalidated) from pg_constraint c join tbl t on t.oid=c.conrelid
 union all
 select 'indexes',indexname,jsonb_build_array(indexdef) from pg_indexes where schemaname='public'
 union all
 select 'policies',schemaname||'.'||tablename||'.'||policyname,jsonb_build_array(permissive,roles,cmd,qual,with_check) from pg_policies where schemaname='public' or (schemaname='storage' and tablename in ('buckets','objects'))
 union all
 select 'triggers',c.relname||'.'||t.tgname,jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled) from pg_trigger t join pg_class c on c.oid=t.tgrelid
 join pg_proc f on f.oid=t.tgfoid
 where not t.tgisinternal and (c.relnamespace='public'::regnamespace or f.pronamespace='public'::regnamespace)
 union all
 select 'functions',p.proname||'('||oidvectortypes(p.proargtypes)||')',jsonb_build_array(
   replace(p.prosrc,chr(13),''),pg_get_function_arguments(p.oid),pg_get_function_result(p.oid),p.prosecdef,p.provolatile, p.proisstrict, p.proparallel, p.proretset, (select lanname from pg_language where oid=p.prolang),p.proconfig,pg_get_userbyid(p.proowner),
   has_function_privilege('anon',p.oid,'EXECUTE'),
   has_function_privilege('authenticated',p.oid,'EXECUTE'),
   has_function_privilege('service_role',p.oid,'EXECUTE'))
 from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f'
   and p.prorettype <> 'event_trigger'::regtype
   and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
 union all
 select 'enums',t.typname||'.'||e.enumlabel,jsonb_build_array(e.enumsortorder) from pg_type t join pg_enum e on t.oid=e.enumtypid where t.typnamespace='public'::regnamespace
 union all
 select 'views',t.relname,jsonb_build_array(pg_get_viewdef(t.oid),c.reloptions)
 from tbl t join pg_class c on t.oid=c.oid where t.relkind='v'
 union all
 select 'sequences',t.relname,jsonb_build_array(s.seqstart,s.seqincrement,s.seqmin,s.seqmax,s.seqcycle,s.seqcache,
   has_sequence_privilege('anon',t.oid,'USAGE,UPDATE'),has_sequence_privilege('authenticated',t.oid,'USAGE,UPDATE'),
   has_sequence_privilege('service_role',t.oid,'USAGE,UPDATE'))
 from tbl t join pg_sequence s on s.seqrelid=t.oid
 union all
 select 'table_grants',t.relname||'.'||r,jsonb_build_array(has_table_privilege(r,t.oid,'SELECT'),
   has_table_privilege(r,t.oid,'INSERT'),
   has_table_privilege(r,t.oid,'UPDATE'),
   has_table_privilege(r,t.oid,'DELETE'),
   has_table_privilege(r,t.oid,'TRUNCATE')) from tbl t cross join unnest(array['anon','authenticated','service_role']) x(r) where relkind='r'
)
select grp, count(*) as n,encode(sha256(convert_to(jsonb_object_agg(ident,obj)::text,'UTF8')),'hex') as sha
from items group by grp order by grp;
