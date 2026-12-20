import { coreSite } from '../data/core-site.js';
import { renderProductManager, renderServiceManager } from './product-management.js';
import { renderNotifications, updateBell } from './notifications.js';
import { renderEnquiryList, renderEnquiryRecord } from './enquiries.js';
import { dashboardMarkup } from './dashboard.js';
import { renderStaff } from './staff.js';
import { bindPasswordControls } from './password-controls.js';
import { ADMIN_API_BASE_URL, STATIC_ADMIN_HOST, STATIC_ADMIN_MESSAGE } from '../data/admin-config.js';
import { bindProductImageFallbacks } from '../components/product-image.js';
import { initializeThemeToggle } from '../features/theme.js';

const base = ADMIN_API_BASE_URL.replace(/\/+$/, '');
const page = document.body.dataset.adminPage;
const app = document.querySelector('#admin-app');
// A history traversal must revalidate the cookie before displaying customer data.
if (page !== 'login') {
  window.addEventListener('pagehide', () => app?.replaceChildren());
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}
let currentProfile = null;
const esc = (v = '') => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const date = (v) => v ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v)) : '—';
const toast = (message, error = false) => { const n = document.querySelector('#admin-toast'); if (n) { n.textContent = message; n.className = `admin-toast${error ? ' is-error' : ''}`; n.hidden = false; setTimeout(() => { n.hidden = true; }, 5000); } };

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`${base}${path}`, { credentials: 'include', signal: AbortSignal.timeout(15000), redirect: 'error',
      ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) } });
  } catch {
    throw new Error(base === 'http://127.0.0.1:4175'
      ? 'The local API could not be reached on port 4175. Start the local enquiry API and retry.'
      : 'The admin service could not be reached. Please try again.');
  }
  const data = await response.json().catch(() => null);
  if (page !== 'login' && (response.status === 401 || (response.status === 403 && data?.code === 'ACCOUNT_DISABLED'))) {
    app?.replaceChildren();
    location.replace(response.status === 401 ? 'index.html?expired=1' : 'index.html?disabled=1');
  }
  if (!response.ok) { const error = new Error(data?.error || `Request failed (${response.status}).`); error.status = response.status; throw error; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The admin API returned an unexpected response. Check the API address and retry.');
  return data;
}
const json = (data) => JSON.stringify(data);

function renderLogin() {
  bindPasswordControls();
  const form = document.querySelector('#admin-login-form');
  if (!form) return;
  const restoration = api('/api/auth/session').then(() => { location.replace('dashboard.html'); return true; }).catch(error => {
    if (error.status !== 401) document.querySelector('#admin-login-status').textContent = error.message;
    return false;
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const status = document.querySelector('#admin-login-status'); const button = form.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = 'Signing in…'; form.setAttribute('aria-busy', 'true'); status.textContent = 'Signing in…';
    try { if (await restoration) return; await api('/api/auth/login', { method: 'POST', body: json({ email: form.email.value, password: form.password.value }) }); location.href = 'dashboard.html'; }
    catch (error) { status.textContent = error.message; form.password.value = ''; }
    finally { button.disabled = false; button.textContent = 'Sign in'; form.removeAttribute('aria-busy'); }
  });
  form.querySelector('button[type="submit"]').disabled = false;
  const loginStatus = document.querySelector('#admin-login-status');
  if (new URLSearchParams(location.search).has('expired')) loginStatus.textContent = 'Your session expired. Please sign in again.';
  if (new URLSearchParams(location.search).has('disabled')) loginStatus.textContent = 'This account is disabled or not authorized. Contact your administrator.';
  const resetForm = document.querySelector('#password-reset-request');
  const resetToggle = document.querySelector('#show-password-reset');
  if (coreSite && resetToggle) resetToggle.hidden = true;
  resetToggle?.addEventListener('click', () => {
    const shown = !resetForm.hidden;
    resetForm.hidden = shown;
    resetToggle.setAttribute('aria-expanded', String(!shown));
    if (!shown) resetForm.email.focus();
  });
  resetForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const status = document.querySelector('#password-reset-status');
    const button = resetForm.querySelector('button[type="submit"]');
    button.disabled = true; status.textContent = 'Requesting reset instructions…';
    try {
      const result = await api('/api/auth/password-reset', { method: 'POST', body: json({ email: resetForm.email.value.trim() }) });
      status.textContent = result.message;
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  });
}

const links = [['dashboard', 'Overview', 'dashboard.html'], ['enquiries', 'Enquiries', 'enquiries.html'], ['products', 'Products', 'products.html'], ['product-images', 'Product images', 'product-images.html'], ['services', 'Services', 'services.html'], ['staff', 'Staff', 'staff.html'], ['notifications', 'Notifications', 'notifications.html'], ['activity', 'Activity', 'activity.html'], ['settings', 'Settings', 'settings.html']];
function visibleNavigation(profile) {
  const available = coreSite ? links.filter(([key]) => !['settings', 'services'].includes(key)) : links;
  return available.filter(([key]) => key === 'settings' ? profile.role === 'SUPER_ADMIN' : ['staff', 'products', 'product-images', 'services'].includes(key) ? ['SUPER_ADMIN', 'ADMIN'].includes(profile.role) : true);
}
function shell(profile) {
  const navigation = visibleNavigation(profile).map(([key, label, href]) => `<a href="${href}" ${page === key || (page === 'enquiry-details' && key === 'enquiries') ? 'aria-current="page"' : ''}>${label}</a>`).join('');
  app.innerHTML = `<header class="admin-topbar"><a class="wordmark" href="../index.html"><img class="brand-logo" src="../assets/images/logo/visiontech-vt-logo.png" width="44" height="36" alt=""><span class="brand-name">VisionTech <small>Solutions™</small></span></a><div class="admin-user"><a class="admin-bell" href="notifications.html" aria-label="Notifications"><span aria-hidden="true">&#128276;</span> Notifications <span id="unread-count" class="admin-badge" hidden>0</span></a><span>${esc(profile.full_name || profile.notification_email || 'Admin')} · ${esc(profile.role)}</span><button class="theme-toggle admin-theme-toggle" type="button" data-theme-toggle aria-pressed="false" aria-label="Switch to dark theme" title="Switch to dark theme"><span aria-hidden="true" data-theme-icon>☾</span></button><button class="button button-outline" data-action="logout">Sign out</button></div></header><div class="admin-layout"><aside class="admin-sidebar" aria-label="Admin navigation">${navigation}<a href="../index.html">View website</a></aside><main id="admin-main" class="admin-content"><div id="admin-toast" class="admin-toast" role="status" hidden></div><div id="admin-view"><p class="admin-loading" role="status">Loading secure admin data…</p></div></main></div>`;
  initializeThemeToggle(app.querySelector('.admin-topbar'));
  app.querySelector('[data-action="logout"]').addEventListener('click', async (event) => {
    const button = event.currentTarget; button.disabled = true; button.textContent = 'Signing out…';
    try { await api('/api/auth/logout', { method: 'POST' }); location.replace('index.html'); }
    catch { toast('Sign out could not be confirmed. Check your connection and try again.', true); button.disabled = false; button.textContent = 'Sign out'; }
  });
  const refreshUnread = async () => { try { const result = await api('/api/admin/notifications?view=count'); updateBell(result.unread); } catch { /* Inbox provides retry feedback. */ } };
  refreshUnread(); window.setInterval(refreshUnread, 60000);
}
function heading(title, subtitle, action = '') { return `<div class="admin-page-heading"><div><p class="eyebrow">VisionTech Solutions™ · Private</p><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`; }
function table(headers, rows) { return `<div class="admin-table-wrap" role="region" tabindex="0" aria-label="Scrollable records"><table class="admin-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${headers.length}">${empty('No records found.')}</td></tr>`}</tbody></table></div>`; }
function empty(message) { return `<div class="admin-empty"><strong>${esc(message)}</strong><span>Records will appear here after they are saved.</span></div>`; }
function statusBadge(status) { return `<span class="admin-badge status-${esc(status).toLowerCase()}">${esc(status || 'NEW').replaceAll('_', ' ')}</span>`; }

async function renderDashboard() {
  const data = await api('/api/admin/overview');
  document.querySelector('#admin-view').innerHTML = dashboardMarkup(data, currentProfile, {
    heading, table, statusBadge, esc, date, links: visibleNavigation(currentProfile)
  });
}
async function renderGeneric() {
  const view = document.querySelector('#admin-view');
  if (page === 'product-images') {
    const { products, assets } = await api('/api/admin/products');
    view.innerHTML = heading('Product image review', 'Private media, grouped by model. Manage matching attachments in Products.') +
      '<a href="products.html">Manage products and photographs</a><label class="admin-search">Search model or category <input id="image-search" type="search"></label>' +
      '<div class="admin-image-grid"></div><p role="status" id="image-count"></p>';
    const search = view.querySelector('#image-search');
    const render = () => {
      const query = search.value.trim().toLowerCase();
      const rows = products.filter(p => (p.model + ' ' + p.category_id).toLowerCase().includes(query));
      view.querySelector('.admin-image-grid').innerHTML = rows.map(p => {
        const media = assets.filter(asset => asset.model === p.model);
        const photos = media.map(asset => '<figure><span class="product-image-frame" data-product-image-frame><img loading="lazy" data-product-image src="' +
          base + '/api/admin/products/images/' + encodeURIComponent(asset.id) + '" alt="Private photograph of ' + esc(p.model) + '"></span><figcaption>' +
          (asset.approved ? 'Rights approved' : 'Awaiting rights review') + '</figcaption></figure>').join('');
        const source = p.record.image?.sourcePageUrl || '';
        const link = /^https:\/\/cpplusworld\.com\//i.test(source) ? '<a href="' + esc(source) + '" rel="noopener noreferrer" target="_blank">Open source product page</a>' : '';
        return '<article class="admin-card admin-image-card"><h2>' + esc(p.model) + '</h2><p>' + esc(p.record.name || 'Name not yet verified') +
          ' · ' + esc(p.category_id) + '</p><p>Model match: ' + esc(p.record.imageModelMatchVerified ? 'Verified' : p.record.image?.matchStatus || 'Not verified') +
          '</p>' + (photos || '<p>No private photographs registered.</p>') + link + '</article>';
      }).join('');
      bindProductImageFallbacks(view);
      view.querySelector('#image-count').textContent = rows.length ? rows.length + ' matching products.' : 'No matching products.';
    };
    search.addEventListener('input', render);
    render();
    return;
  }
  if (page === 'notifications') return renderNotifications({api,view,heading,esc,date,toast,profile:currentProfile});
  if (page === 'activity') {
    const actorId = new URLSearchParams(location.search).get('actor');
    const data = await api(`/api/admin/activity${actorId ? `?actor=${encodeURIComponent(actorId)}` : ''}`);
    const title = actorId ? 'Staff activity' : 'Administrative activity';
    view.innerHTML = `${heading(title, 'Audit history from protected database records.', actorId ? '<a class="button button-outline" href="staff.html">Back to staff</a>' : '')}${data.activity.length ? table(['Action','Record','Actor','Details','Time'],data.activity.map((a) => `<tr><td>${esc(a.action.replaceAll('_',' '))}</td><td>${esc(a.entity_type)}${a.entity_id ? ` · ${esc(a.entity_id)}` : ''}</td><td>${esc(a.actor_id || 'System')}</td><td>${esc(JSON.stringify(a.details || {}))}</td><td>${date(a.created_at)}</td></tr>`).join('')) : empty('No activity recorded.')}`;
    return;
  }
  if (page === 'staff') { await renderStaff({ view, api, profile: currentProfile, esc, date, toast }); return; }
  if (page === 'products' && !['ADMIN','SUPER_ADMIN'].includes(currentProfile.role)) { view.innerHTML = '<p role="alert">Product management requires administrator access.</p>'; return; }
  if (page === 'products') return renderProductManager({api,view,esc,heading,toast});
  if (page === 'services') return renderServiceManager({api,view,esc,heading,toast});
  if (page === 'settings') { const data=await api('/api/admin/settings');const s=data.settings;view.innerHTML=`${heading('Site settings','Control which verified business contact details are published.')}<form id="settings-form" class="admin-card admin-settings"><p>Values remain private unless their matching publication switch is enabled. Enter only approved business details.</p><label>Business email<input type="email" name="email" maxlength="254" value="${esc(s.email||'')}"></label><label>Business phone<input name="phone" maxlength="40" value="${esc(s.phone||'')}"></label><label>Business address<textarea name="address" maxlength="500">${esc(s.address||'')}</textarea></label><label>Business hours<input name="businessHours" maxlength="300" value="${esc(s.businessHours||'')}"></label><label>Google Maps URL<input type="url" name="mapUrl" maxlength="1000" value="${esc(s.mapUrl||'')}"></label>${[['showEmail','Publish business email'],['showPhone','Publish business phone'],['showAddress','Publish business address'],['showBusinessHours','Publish business hours'],['showMap','Publish Google Maps link']].map(([key,label])=>`<label><input type="checkbox" name="${key}" ${s[key]?'checked':''}> ${label}</label>`).join('')}<button class="button button-primary">Save publication settings</button></form>`;view.querySelector('#settings-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget;const settings=Object.fromEntries([...f.querySelectorAll('[type=checkbox]')].map(x=>[x.name,x.checked]));for(const key of ['email','phone','address','businessHours','mapUrl'])settings[key]=f.elements[key].value.trim();try{await api('/api/admin/settings',{method:'PATCH',body:json({settings})});toast('Settings saved.');}catch(err){toast(err.message,true);}});return; }
}

async function boot() {
  if (STATIC_ADMIN_HOST) {
    const target = app || document.querySelector('#admin-login');
    target.innerHTML = `<section class="admin-login-card"><h1>Staff sign-in</h1><p>${esc(STATIC_ADMIN_MESSAGE)}</p><a href="../index.html">Back to website</a></section>`;
    return;
  }
  if (page === 'login') { initializeThemeToggle(document); renderLogin(); return; }
  try { const { profile } = await api('/api/auth/session'); currentProfile = profile; shell(profile); }
  catch (error) {
    if (error.status === 401) return;
    if (error.status === 403) { location.replace('index.html?disabled=1'); return; }
    app.innerHTML = `<main class="admin-login-shell"><section class="admin-login-card"><h1>Unable to verify your session</h1><p>${esc(error.message)}</p><button class="button button-primary" id="session-retry">Try again</button></section></main>`;
    app.querySelector('#session-retry').addEventListener('click', () => location.reload()); return;
  }
  try { if (page === 'dashboard') await renderDashboard(); else if (page === 'enquiries' || page === 'enquiry-details') {
    const render = page === 'enquiries' ? renderEnquiryList : renderEnquiryRecord;
    await render({ api, profile: currentProfile, view: document.querySelector('#admin-view'), heading, table, esc, date, toast });
  } else await renderGeneric(); }
  catch (error) { const view = document.querySelector('#admin-view'); if (view) { view.innerHTML = `${heading('Unable to load this section', 'The request failed or your account does not have permission.')}<div class="admin-callout" role="alert">${esc(error.message)}</div><button class="button button-outline" id="admin-retry">Try again</button>`; view.querySelector('#admin-retry').addEventListener('click', () => location.reload()); } }
}
boot();
