import { sb } from './supabase.mjs';
import { publicDatabaseReady } from './config.mjs';
import { reply, handleError } from './http.mjs';

export async function publicSiteContent(req, res, section) {
  if (req.headers.origin === 'https://manavdetroja.github.io') res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
  res.setHeader('Vary','Origin');
  if (req.method !== 'GET') return reply(res,405,{error:'Use GET.'},{Allow:'GET'});
  if (!publicDatabaseReady()) return reply(res,503,{error:'Published content is unavailable.'});
  try {
    if (section === 'services') {
      const records = await sb('/rest/v1/service_content?select=record&is_visible=eq.true&order=id.asc');
      return reply(res,200,{services:records.map(row=>row.record)});
    }
    if (section === 'contact-settings') {
      const settings = await sb('/rest/v1/rpc/public_contact_settings',{method:'POST',body:{}});
      return reply(res,200,settings || {});
    }
    return reply(res,404,{error:'Not found.'});
  } catch (error) { handleError(error,req,res); }
}
