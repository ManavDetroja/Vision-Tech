import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

test('contact and credential forms keep sensitive fields out of GET URLs before modules initialize', async () => {
  for (const [file, id, guarded] of [
    ['contact.html','contact-enquiry-form',true], ['admin/index.html','admin-login-form',true],
    ['admin/index.html','password-reset-request',false], ['admin/reset-password.html','password-reset-form',true],
    ['admin/accept-invitation.html','invitation-form',true]
  ]) {
    const source = await readFile(new URL('../../' + file, import.meta.url), 'utf8');
    const form = [...source.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].find(m => m[1].includes('id="'+id+'"'));
    assert.ok(form, id);
    assert.match(form[1], /\bmethod="post"/i, id);
    if (guarded) assert.match(form[2], /<button\b(?=[^>]*type="submit")(?=[^>]*\bdisabled\b)[^>]*>/, id);
    else assert.match(form[1], /\bhidden\b/, id);
  }
});

test('GitHub Pages login and dashboard explain private hosting without attempting authentication', {
  skip: !process.env.VT_PLAYWRIGHT_MODULE && 'Requires a local Chromium installation'
}, async()=>{
  const {chromium}=createRequire(import.meta.url)(process.env.VT_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({headless:true,executablePath:process.env.VT_BROWSER_EXECUTABLE});
  try {
    const page=await browser.newPage();const errors=[],api=[];
    page.on('pageerror',e=>errors.push(e.name));
    await page.route('**/*',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path.includes('/api/')) { api.push(path); return route.abort(); }
      const relative=path.replace(/^\/Vision-Tech\//,'');
      if(!/^(?:admin|assets|js|css)\/[\w./-]+$/.test(relative)) return route.abort();
      try {
        const data=await readFile(new URL('../../'+relative,import.meta.url));
        const mime={js:'text/javascript',html:'text/html',css:'text/css',png:'image/png'};
        return route.fulfill({status:200,contentType:mime[relative.split('.').pop()]||'application/octet-stream',body:data});
      } catch {return route.abort();}
    });
    for(const file of ['index','dashboard']){
      await page.goto('https://manavdetroja.github.io/Vision-Tech/admin/'+file+'.html');
      await page.getByText('Staff sign-in is available on the private admin site.', {exact:false}).waitFor();
      assert.equal(await page.locator('input[type=password]').count(),0);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(api,[]);
  } finally {await browser.close();}
});
