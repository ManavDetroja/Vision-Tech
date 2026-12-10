-- Review draft. Replace the existing RPCs in place to retain their owners and ACLs.
-- The regprocedure casts fail closed if either exact signature is missing.
do $guard$
begin
  if (select count(*) from pg_catalog.pg_proc
      where oid in (
        'public.admin_add_enquiry_note(uuid,text)'::pg_catalog.regprocedure,
        'public.admin_set_staff(uuid,uuid,text,text,text,text)'::pg_catalog.regprocedure
      ) and proowner = 'postgres'::pg_catalog.regrole and prosecdef) <> 2 then
    raise exception 'Expected two existing postgres-owned SECURITY DEFINER functions';
  end if;
end;
$guard$;

create or replace function public.admin_add_enquiry_note(p_enquiry_id uuid, p_note text)
returns public.enquiry_notes
language plpgsql security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_role public.admin_role;
  v_note public.enquiry_notes;
begin
  select role into v_role from public.profiles
    where id = v_actor and account_state = 'ACTIVE'
    for share;
  if not found or v_role not in ('SUPER_ADMIN', 'ADMIN', 'STAFF') then
    raise exception 'Forbidden';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 1 and 4000 then
    raise exception 'Forbidden or invalid note';
  end if;

  -- Qualify and lock the same row. Reassignment conflicts with this shared lock.
  perform 1 from public.enquiries
    where id = p_enquiry_id
      and (v_role in ('SUPER_ADMIN', 'ADMIN') or (v_role = 'STAFF' and assigned_to = v_actor))
    for share;
  if not found then
    if v_role = 'STAFF' then raise exception 'Forbidden'; end if;
    raise exception 'Enquiry not found';
  end if;

  insert into public.enquiry_notes(enquiry_id, author_id, note)
    values (p_enquiry_id, v_actor, btrim(p_note)) returning * into v_note;
  insert into public.admin_activity(actor_id, action, entity_type, entity_id, details)
    values (v_actor, 'ENQUIRY_NOTE_ADDED', 'ENQUIRY', p_enquiry_id, jsonb_build_object('noteId', v_note.id));
  return v_note;
end;
$$;

create or replace function public.admin_set_staff(
  p_actor uuid, p_target uuid, p_role text, p_state text, p_name text, p_email text
)
returns void
language plpgsql security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_actor_role public.admin_role;
begin
  -- This service-only RPC receives the actor ID from the authenticated backend.
  select role into v_actor_role from public.profiles
    where id = p_actor and account_state = 'ACTIVE'
    for share;
  if not found or v_actor_role not in ('SUPER_ADMIN', 'ADMIN') then
    raise exception 'Forbidden';
  end if;
  if p_role is null or p_role not in ('ADMIN', 'STAFF')
     or p_state is null or p_state not in ('ACTIVE', 'DISABLED') then
    raise exception 'Invalid staff settings';
  end if;
  if p_name is null or length(trim(p_name)) < 2 or length(p_name) > 100
     or p_email is null or length(p_email) > 254
     or p_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Invalid staff details';
  end if;
  if p_actor = p_target then raise exception 'Staff profile not found or protected'; end if;
  if v_actor_role = 'ADMIN' and p_role <> 'STAFF' then
    raise exception 'Only a super administrator may manage administrator accounts';
  end if;

  -- Lock only an eligible target. Disabled STAFF/ADMIN may be reactivated.
  perform 1 from public.profiles
    where id = p_target
      and (role = 'STAFF' or (role = 'ADMIN' and v_actor_role = 'SUPER_ADMIN'))
    for update;
  if not found then raise exception 'Staff profile not found or protected'; end if;
  update public.profiles
    set role = p_role::public.admin_role,
        account_state = p_state::public.account_state,
        full_name = trim(p_name),
        notification_email = lower(trim(p_email))
    where id = p_target;

  insert into public.admin_activity(actor_id, action, entity_type, entity_id, details)
    values (p_actor, 'STAFF_SETTINGS_CHANGED', 'STAFF', p_target,
      jsonb_build_object('role', p_role, 'state', p_state));
end;
$$;
