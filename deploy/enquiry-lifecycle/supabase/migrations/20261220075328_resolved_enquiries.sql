-- Standalone review migration for the direct-save schema. Never replay the OTP draft.
-- The new enum member can only be stored after this transaction commits.
-- Require the original secured RPCs before replacing them with unchanged signatures.
do $guard$
begin
  if (select count(*) from pg_catalog.pg_proc
      where oid in ('public.admin_update_enquiry_status(uuid,text)'::regprocedure,
                    'public.admin_dashboard_stats()'::regprocedure,
                    'public.enqueue_due_followups()'::regprocedure)
        and prosecdef and proowner = 'postgres'::regrole
        and not has_function_privilege('anon', oid, 'execute')
        and has_function_privilege('authenticated', oid, 'execute') = (proname <> 'enqueue_due_followups')
        and encode(sha256(convert_to(replace(prosrc,chr(13),''),'UTF8')),'hex') =
          case proname
            when 'admin_update_enquiry_status' then '6ad6f11eecb456c647f05b2a4ed39ca8385cdba6c788ba7d54de07d9113c362f'
            when 'admin_dashboard_stats' then '9d963d447f5bfae78284f4aa65b5f7f0ccda15cc574897dacdb48e939788f759'
            when 'enqueue_due_followups' then 'f6d2641c725bffc74c97fc513c08016e4757cb0526a3ad4428eebde44d1e53d7'
          end) <> 3 then
    raise exception 'Unexpected function definition or privileges. Stop and review schema drift.';
  end if;
end;
$guard$;

alter type public.enquiry_status add value if not exists 'RESOLVED' before 'CLOSED';

create or replace function public.admin_update_enquiry_status(
  p_enquiry_id uuid, p_status text
) returns public.enquiries
language plpgsql security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_row public.enquiries;
begin
  select p.role::text into v_role
    from public.profiles p
    where p.id = v_actor and p.account_state = 'ACTIVE'
    for share;
  if v_role is null or p_status is null
     or p_status not in ('NEW','CONTACTED','IN_PROGRESS','RESOLVED','CONVERTED','CLOSED') then
    raise exception 'Forbidden or invalid status';
  end if;

  update public.enquiries as e
     set status = p_status::public.enquiry_status,
         converted_at = case when p_status = 'CONVERTED' then coalesce(e.converted_at, now()) else e.converted_at end,
         closed_at = case when p_status = 'CLOSED' then coalesce(e.closed_at, now()) else e.closed_at end,
         resolved_at = case when p_status in ('RESOLVED','CLOSED') then coalesce(e.resolved_at, now()) else e.resolved_at end
   where e.id = p_enquiry_id
     and (v_role in ('SUPER_ADMIN','ADMIN') or (v_role = 'STAFF' and e.assigned_to = v_actor))
   returning e.* into v_row;
  if not found then
    if v_role = 'STAFF' then raise exception 'Forbidden'; end if;
    raise exception 'Enquiry not found';
  end if;
  insert into public.admin_activity(actor_id,action,entity_type,entity_id,details)
    values(v_actor,'ENQUIRY_STATUS_CHANGED','ENQUIRY',p_enquiry_id,jsonb_build_object('status',p_status));
  return v_row;
end;
$$;

create or replace function public.admin_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, auth, pg_temp
as $$
declare v_role text := public.current_admin_role();
begin
  if v_role is null then raise exception 'Forbidden'; end if;
  return jsonb_build_object(
    'enquiriesTotal', (select count(*) from public.enquiries where v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid()),
    'new', (select count(*) from public.enquiries where status = 'NEW' and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'contacted', (select count(*) from public.enquiries where status = 'CONTACTED' and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'inProgress', (select count(*) from public.enquiries where status = 'IN_PROGRESS' and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'converted', (select count(*) from public.enquiries where status = 'CONVERTED' and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'resolved', (select count(*) from public.enquiries where status::text = 'RESOLVED' and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'closed', (select count(*) from public.enquiries where status = 'CLOSED' and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'followUpDue', (select count(*) from public.enquiries where follow_up_at <= now() and status in ('NEW', 'CONTACTED', 'IN_PROGRESS') and (v_role in ('SUPER_ADMIN', 'ADMIN') or assigned_to = auth.uid())),
    'products', case when v_role in ('SUPER_ADMIN', 'ADMIN') then (select count(*) from public.products) else null end,
    'activeStaff', case when v_role in ('SUPER_ADMIN', 'ADMIN') then (select count(*) from public.profiles where account_state = 'ACTIVE') else null end,
    'monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', to_char(month_start, 'Mon'),
        'enquiries', (select count(*) from public.enquiries e
          where e.created_at >= month_start and e.created_at < month_start + interval '1 month'
          and (v_role in ('SUPER_ADMIN', 'ADMIN') or e.assigned_to = auth.uid()))
      ) order by month_start), '[]'::jsonb)
      from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') as months(month_start)
    )
  );
end;
$$;

create or replace function public.enqueue_due_followups() returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into public.admin_notifications(recipient_id,enquiry_id,reminder_for,kind,title)
  select e.assigned_to,e.id,e.follow_up_at,'FOLLOW_UP_DUE','An assigned enquiry is due for follow-up'
  from public.enquiries e join public.profiles p on p.id=e.assigned_to
  where p.account_state='ACTIVE' and e.follow_up_at<=now() and e.status in ('NEW','CONTACTED','IN_PROGRESS')
  and not exists(select 1 from public.admin_notifications n where n.recipient_id=e.assigned_to and n.enquiry_id=e.id and n.reminder_for=e.follow_up_at)
  order by e.follow_up_at,e.id limit 100 on conflict do nothing;
$$;
