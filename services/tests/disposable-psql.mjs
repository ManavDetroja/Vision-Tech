// Only the clean, loopback-only clones made by rehearse-local-migrations.py.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

export async function disposableDatabase(db) {
  const port=Number(process.env.VT_LOCAL_PGPORT);
  assert.ok(Number.isInteger(port) && port>1024 && port<=65535,'Specify the disposable local PG port');
  assert.ok(['vt_direct_submission_test','vt_admin_workflow_test'].includes(db));
  function query(sql, variables={}) {
    return new Promise((resolve,reject)=>{
      const args=['-XAtqw','-h','127.0.0.1','-p',String(port),'-U','postgres','-d',db,'-v','ON_ERROR_STOP=1'];
      for(const [k,v] of Object.entries(variables)) args.push('-v',k+'='+v);
      const env={...process.env};for(const k of Object.keys(env)) if(k.startsWith('PG')) delete env[k];
      const child=spawn(process.env.VT_LOCAL_PSQL || 'psql',args,{env,windowsHide:true});
      let stdout='';child.stdout.on('data',b=>stdout+=b);
      child.stderr.resume();child.on('error',reject);
      child.on('close',code=>code?reject(Error('Disposable SQL operation failed')):resolve(stdout.trim()));
      child.stdin.on('error',()=>{});child.stdin.end(sql+'\n');
    });
  }
  assert.equal(await query("select current_database()||'|'||inet_server_addr()||'|'||inet_server_port()"),db+'|127.0.0.1/32|'+port);
  assert.equal(await query('select count(*) from public.enquiries'), '0');
  assert.equal(await query('select count(*) from auth.users'),'0');
  return query;
}
