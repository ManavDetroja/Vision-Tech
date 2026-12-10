import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

test('local importer requires an independently verified manager session and separate file-write authorization', async () => {
  let role = 'STAFF', active = true, status = 200;
  const cookie = 'vt_admin_session=' + randomBytes(32).toString('base64url');
  const auth = createServer((req,res) => {
    assert.equal(req.url,'/api/auth/session');
    assert.equal(req.headers.cookie,cookie);
    res.writeHead(status,{'Content-Type':'application/json'});
    res.end(JSON.stringify({profile:{role,account_state:active?'ACTIVE':'DISABLED'}}));
  });
  auth.listen(0,'127.0.0.1');
  await once(auth,'listening');
  const origin = 'http://127.0.0.1:5500';
  const child = spawn(process.execPath,['services/cpplus-importer.mjs'], {
    env:{SystemRoot:process.env.SystemRoot,CPPLUS_IMPORTER_PORT:'0',CPPLUS_IMPORTER_ORIGIN:origin,
      ADMIN_API_PORT:String(auth.address().port)}, windowsHide:true,stdio:['ignore','pipe','ignore']
  });
  const exited = once(child,'exit');
  try {
    const output = await Promise.race([once(child.stdout,'data').then(([buf])=>String(buf)),
      exited.then(()=>{throw Error('Importer exited before listening');})]);
    const base = output.match(/http:\/\/127\.0\.0\.1:\d+/)[0];
    async function send(path, body, headers = {}) {
      return fetch(base+'/api/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...headers},body});
    }
    // Invalid model or absent operator token on allowed paths prevents external I/O and file writes.
    assert.equal((await send('lookup','{}',{Cookie:''})).status,401);
    assert.equal((await send('lookup','{}',{Origin:'http://localhost:5500'})).status,403);
    assert.equal((await send('approve','{}')).status,403);
    for (role of ['ADMIN','SUPER_ADMIN']) {
      assert.equal((await send('lookup','{}')).status,400);
      assert.equal((await send('approve','{"modelNumber":"VT-FIXTURE"}')).status,401);
      assert.equal((await send('lookup','x'.repeat(20001))).status,413);
    }
    active = false;
    assert.equal((await send('lookup','{}')).status,403);
    status = 401;
    assert.equal((await send('lookup','{}')).status,401);
    status = 503;
    assert.equal((await send('lookup','{}')).status,503);
  } finally {
    child.kill();
    await exited;
    auth.closeAllConnections();
    await new Promise(resolve=>auth.close(resolve));
  }
});
