// Local, disposable equivalent of the PostgREST boundary for the browser drill.
// The password authority and HTTP transport are fixtures. RPCs, roles and rows are PostgreSQL.
import assert from 'node:assert/strict';
import { disposableDatabase } from './disposable-psql.mjs';

export async function postgresFixture(user) {
  const query=await disposableDatabase('vt_admin_workflow_test');
  const actor=user.id;
  await query("insert into auth.users(id,email) values(:'actor',:'mail');"+
    "update public.profiles set role='ADMIN',account_state='ACTIVE' where id=:'actor';",
    {actor,mail:user.email});
  const auth=async(statement,params={})=>JSON.parse(await query(
    "begin;set local role authenticated;set local request.jwt.claim.role='authenticated';"+
    "set local request.jwt.claim.sub=:'actor';"+statement+";commit;",{actor,...params}));
  const stats=()=>auth("select public.admin_dashboard_stats()");
  return {
    async submit(data){
      const receipt=JSON.parse(await query("begin;set local role service_role;set local request.jwt.claim.role='service_role';"+
        "select public.submit_public_enquiry(:'payload'::jsonb,:'key',:'hash');commit;",
        {payload:JSON.stringify(data.p_payload),key:data.p_idempotency_key,hash:data.p_rate_hash}));
      assert.equal(receipt.enquiryCode,await query('select enquiry_code from public.enquiries'));
      return receipt;
    },
    enquiry:()=>auth('select to_jsonb(e) from public.enquiries e'),
    stats,
    notes:()=>auth("select coalesce(jsonb_agg(n),'[]') from public.enquiry_notes n"),
    assign:data=>auth("select to_jsonb(public.admin_assign_enquiry(:'id',:'assignee'))",
      {id:data.p_enquiry_id,assignee:data.p_assignee}),
    follow:data=>auth("select to_jsonb(public.admin_set_enquiry_follow_up(:'id',:'at'))",
      {id:data.p_enquiry_id,at:data.p_follow_up_at}),
    addNote:data=>auth("select to_jsonb(public.admin_add_enquiry_note(:'id',:'note'))",
      {id:data.p_enquiry_id,note:data.p_note}),
    async status(data){
      const changed=await auth("select to_jsonb(public.admin_update_enquiry_status(:'id',:'next'))",
        {id:data.p_enquiry_id,next:data.p_status});
      const totals=await stats();
      assert.equal(totals[{CONTACTED:'contacted',IN_PROGRESS:'inProgress',RESOLVED:'resolved',CLOSED:'closed'}[data.p_status]],1);
      assert.equal(totals.resolved+totals.closed,Number(['RESOLVED','CLOSED'].includes(changed.status)));
      return changed;
    },
    saveProduct:data=>auth("select to_jsonb(public.admin_save_catalogue_product(:'id',:'changes'::jsonb,:'cat',:'visible'::boolean,nullif(:'expected','')::timestamptz))",
      {id:data.p_id,changes:JSON.stringify(data.p_changes),cat:data.p_category,visible:String(data.p_visible),expected:data.p_expected||''}),
    async verify(){
      const totals=await stats();
      assert.equal(totals.enquiriesTotal,1);
      assert.equal(totals.products,1);
      assert.equal(await query("select count(*) from public.products where is_visible and record->>'name'='Edited test camera'"),'1');
      assert.equal(await query("select count(*) from public.enquiries where status='CLOSED' and resolved_at is not null and closed_at is not null"),'1');
      assert.equal(await query("select count(*) from public.enquiry_notes where author_id=:'actor'",{actor}),'1');
      assert.equal(await query("select count(*) from public.admin_activity where actor_id=:'actor' and action='ENQUIRY_STATUS_CHANGED'",{actor}),'4');
      assert.equal(await query("begin;set local role authenticated;select count(*) from public.enquiries;rollback;"),'0');
    }
  };
}
