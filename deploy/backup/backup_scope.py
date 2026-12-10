"""Reviewed PG17 recovery scope and comparison with an independent, protected reference."""
import hashlib
import json
import re
import subprocess
from datetime import datetime, timezone


class Stop(Exception):
    """Safe operator-facing message without source data."""


def require(ok, message):
    if not ok:
        raise Stop(message)


COLUMNS = {
    "profiles": "id full_name notification_email role account_state created_at last_login_at",
    "products": "id model category_id record is_visible created_at updated_at updated_by",
    "enquiries": ("id enquiry_code idempotency_key customer_name customer_email customer_phone enquiry_type "
                  "product_model service_requirement customer_message consented_at created_at status assigned_to "
                  "resolved_at converted_at closed_at follow_up_at updated_at"),
    "enquiry_notes": "id enquiry_id author_id note created_at",
    "admin_activity": "id actor_id action entity_type entity_id details created_at",
    "admin_notifications": "id recipient_id enquiry_id kind title created_at read_at staff_id reminder_for",
    "email_outbox": "id enquiry_id recipient_ids status attempts provider_message_id last_error created_at updated_at sent_at",
    "notification_delivery": ("id notification_id outbox_id state attempts next_attempt lease first_send "
                              "fingerprint provider_id last_error"),
    "product_media": ("id model original_sha jpeg_sha original_type original_bytes jpeg_bytes width height "
                      "uploaded_by created_at approved evidence reviewed_by reviewed_at"),
    "service_content": "id record is_visible updated_at updated_by",
    "site_settings": "id settings updated_at updated_by",
    "submission_rate_limits": "bucket_key window_start hit_count",
}
LEDGER = "supabase_migrations.schema_migrations"
SEQ = "public.enquiry_number_seq"
TABLES = sorted(["public." + name for name in COLUMNS] + [LEDGER])
ARCHIVES = {"application": "public", "ledger": "supabase_migrations"}
SNAPSHOT = re.compile(r"[0-9A-Fa-f]{8}-[0-9A-Fa-f]{8}-[1-9][0-9]*")
DUMP_OPTIONS = ["-w", "-Fc", "--enable-row-security", "--column-inserts", "--rows-per-insert=1"]


def check_scope(query, reader=True):
    catalog = query("""SELECT jsonb_object_agg(n.nspname||'.'||c.relname,
        jsonb_build_object('kind',c.relkind,'rls',c.relrowsecurity,'active',row_security_active(c.oid),
        'partition',c.relispartition,'columns',(SELECT jsonb_agg(a.attname ORDER BY a.attnum)
        FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)))
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname IN ('public','supabase_migrations') AND c.relkind IN ('r','p','S','f','m')""")
    require(isinstance(catalog, dict) and set(catalog) == set(TABLES) | {SEQ},
            "Application or ledger relation inventory differs from review")
    for table in TABLES:
        info = catalog[table]
        require(info["kind"] == "r" and not info["partition"], "Unsupported table structure: " + table)
        if table == LEDGER:
            require("version" in info["columns"], "Missing migration version column")
        else:
            require(set(info["columns"]) == set(COLUMNS[table.split(".")[1]].split()),
                    "Application column inventory differs: " + table)
            require(info["rls"], "Application RLS disabled: " + table)
        if info["rls"]:
            require(info["active"] == reader, "Unexpected effective RLS for " + table)
    require(catalog[SEQ]["kind"] == "S", "Missing enquiry sequence")
    if reader:
        require(query("""SELECT current_user='visiontech_backup_reader' AND session_user=current_user
                    AND NOT rolsuper AND NOT rolbypassrls FROM pg_roles WHERE rolname=current_user"""),
                "Dedicated non-bypass backup login required")
        require(query("""SELECT count(*)=2 AND bool_and(row_security_active(c.oid))
                    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                    WHERE n.nspname='storage' AND c.relname IN ('buckets','objects') AND c.relkind='r'"""),
                "Storage metadata RLS must apply to the reader")
    return catalog[LEDGER]["columns"]


def database_state(query):
    # Each row becomes one fixed-width SHA-256 value. Sort the binary digests,
    # preserving duplicates and ignoring physical row order. No row leaves SQL.
    tables = {}
    for name in TABLES:
        tables[name] = query(f"""SELECT jsonb_build_object('count',count(*),
            'sha256',encode(sha256(coalesce(string_agg(h,''::bytea ORDER BY h),''::bytea)),'hex'))
            FROM (SELECT sha256(convert_to(to_jsonb(t)::text,'UTF8')) h FROM {name} t) rows""")
    sequence = query("SELECT jsonb_build_object('last_value',last_value,'is_called',is_called) FROM " + SEQ)
    return {"tables": tables, "sequence": sequence}


def metadata_digest(state):
    payload = json.dumps(state, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(payload.encode("ascii")).hexdigest()


def dump_archive(env, snapshot, schema, path):
    # Keep output stable across principals and avoid synchronized scans starting mid-table.
    options = env.get("PGOPTIONS", "") + " -c TimeZone=UTC -c synchronize_seqscans=off"
    env = dict(env, PGOPTIONS=options.strip(), PGCLIENTENCODING="UTF8")
    result = subprocess.run(["pg_dump", *DUMP_OPTIONS, "--snapshot=" + snapshot, "--schema=" + schema,
                             "--file=" + str(path)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    require(result.returncode == 0 and not result.stderr, schema + " dump failed or emitted a diagnostic")


def archive_digest(path, env):
    # Fixed psql restrict key only for comparison. Never execute this rendered SQL.
    # Hash actual decoded INSERTs and sequence SET, including zero-row sections.
    with subprocess.Popen(["pg_restore", "--data-only", "--enable-row-security", "--exit-on-error",
                           "--restrict-key=VisionTechDigestOnly", "--file=-", str(path)],
                          env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as process:
        checksum = hashlib.file_digest(process.stdout, "sha256").hexdigest()
        require(process.wait() == 0, "Archive data failed decoding: " + path.name)
    return checksum


def check_reference(reference, project, release):
    require(isinstance(reference, dict) and reference.get("format") == 1 and
            reference.get("project") == project and reference.get("release") == release and
            SNAPSHOT.fullmatch(reference.get("snapshot", "")), "Missing or mismatched trusted snapshot reference")
    age = datetime.now(timezone.utc).timestamp() - reference.get("issued_at", 0)
    require(0 <= age <= 3600, "Independent reference expired or is future-dated")
    require(set(reference["database"]["tables"]) == set(TABLES) and
            set(reference["archives"]) == set(ARCHIVES), "Incomplete independent reference")

