import { supabase } from '../lib/supabase.js';
import { esc, $, toast, refreshSite } from './ui.js';

// A small set of icons (stroke style) used on the dashboard.
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  lang: '<path d="M4 5h9M8.5 3v2M6 5c.6 3.2 2.6 5.8 5.5 7.5M12 5c-.6 3.2-2.6 5.8-5.5 7.5"/><path d="M13 20l4-9 4 9M14.4 17h5.2"/>',
  draft: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>'
};
const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

const ago = (iso) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso)) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} minute${m > 1 ? 's' : ''} ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} hour${h > 1 ? 's' : ''} ago`;
  const d = Math.round(h / 24); if (d < 8) return `${d} day${d > 1 ? 's' : ''} ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
const VERB = { create: 'added', update: 'changed', delete: 'deleted' };
const WHAT = { product: 'the product', category: 'the category', variation: 'the option', variation_type: 'the option list' };
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

// Plain names for pages and traffic sources shown in the visitors part.
const pageName = (p) => {
  const ar = p === '/ar' || p.startsWith('/ar/'); const q = ar ? (p.slice(3) || '/') : p; const tail = ar ? ' (Arabic)' : '';
  if (q === '/') return 'Home page' + tail;
  if (q === '/categories') return 'All products page' + tail;
  if (q === '/about') return 'About us' + tail;
  if (q === '/contact') return 'Contact us' + tail;
  if (q === '/cart') return 'Cart' + tail;
  const nice = (s) => decodeURIComponent(s).replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  if (q.startsWith('/product/')) return nice(q.slice(9)) + tail;
  if (q.startsWith('/category/')) return 'Category: ' + nice(q.slice(10)) + tail;
  return p;
};
const channelName = { Direct: 'Typed the address or used a bookmark', 'Organic Search': 'Found you on Google', 'Organic Social': 'From social media', Referral: 'Clicked a link on another website', Email: 'From an email', 'Paid Search': 'Google ads', Unassigned: 'Not known' };

export async function dashboardView(root, profile) {
  const name = profile.full_name || (profile.email || '').split('@')[0];
  root.innerHTML = `
    <div class="dash-hello"><h1>${greeting()}, ${esc(name)}</h1><p>Here is how your website is doing today.</p></div>

    <h2 class="dash-h">What would you like to do?</h2>
    <div class="dash-actions">
      <a class="act-card" href="#/products/new">${icon('plus', 'ic-red')}<b>Add a product</b><span>Photos, details and description</span></a>
      <a class="act-card" href="#/products">${icon('box', 'ic-blue')}<b>Edit products</b><span>Change a photo, text or status</span></a>
      <a class="act-card" href="#/categories">${icon('grid', 'ic-green')}<b>Categories</b><span>Organise how products are grouped</span></a>
      <a class="act-card" href="/" target="_blank" rel="noopener">${icon('globe', 'ic-amber')}<b>View your website</b><span>See it the way customers do</span></a>
    </div>

    <div class="dash-stats" id="stats"></div>

    <h2 class="dash-h">Needs your attention</h2>
    <div class="card todo-card" id="todo">Checking your catalogue...</div>

    <div id="ga"></div>

    <div class="dash-two">
      <div class="card"><h2>Recent changes</h2><div id="act">Loading...</div></div>
      <div class="card"><h2>Update Google's copy of your site</h2>
        <p class="muted">Your changes appear on the website within seconds. Google's copy of your pages (what shows in search results) updates by itself a few minutes after you finish editing. Press the button if you want it updated right now.</p>
        <button class="btn pri" id="refresh-site">${icon('refresh', 'ic-inline')} Update now</button></div>
    </div>`;

  $('#refresh-site', root).onclick = async () => {
    const st = await refreshSite(true);
    toast(st === 200 ? 'Started. It finishes in about a minute.' : st === 202 ? 'An update was started a moment ago.' : st === 501 ? 'Automatic update is not switched on yet.' : 'Could not start the update.', ![200, 202].includes(st));
  };

  const count = (t, f) => { let q = supabase.from(t).select('id', { count: 'exact', head: true }); if (f) q = f(q); return q.then((r) => (r.error ? null : r.count || 0)); };
  const [nProd, nPub, nCat, noPhoto, noDesc, noAr, log] = await Promise.all([
    count('products'), count('products', (q) => q.eq('status', 'published')), count('categories', (q) => q.is('parent_id', null)),
    count('products', (q) => q.eq('images', '{}')), count('products', (q) => q.or('description.is.null,description.eq.')),
    count('products', (q) => q.is('name_ar', null)),
    supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(8).then((r) => r.data || [])
  ]);
  const notLive = (nProd || 0) - (nPub || 0);

  const tile = (ic, cls, value, label, hint) => `<div class="stat">${icon(ic, cls)}<div><b>${value}</b><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</div></div>`;
  $('#stats', root).innerHTML = [
    tile('box', 'ic-blue', nPub ?? '–', 'Products on your website', nProd != null ? `${nProd} in total` : ''),
    tile('grid', 'ic-green', nCat ?? '–', 'Categories', ''),
    tile('draft', 'ic-amber', notLive, 'Not showing yet', notLive ? 'Drafts or hidden products' : 'Everything is live'),
    `<div class="stat" id="visitors-tile">${icon('users', 'ic-red')}<div><b>…</b><span>Visitors, last 4 weeks</span></div></div>`
  ].join('');

  const row = (ic, cls, n, doneText, todoText, gap) => n === null ? '' : `<div class="todo ${n ? 'open' : 'done'}">${icon(n ? ic : 'check', n ? cls : 'ic-green')}
      <div><b>${n ? todoText.replace('{n}', n) : doneText}</b></div>${n ? `<a class="btn sm" href="#/products" data-gap="${gap}">Show them</a>` : ''}</div>`;
  $('#todo', root).innerHTML = [
    row('camera', 'ic-amber', noPhoto, 'Every product has a photo', '{n} product(s) have no photo', 'nophoto'),
    row('text', 'ic-amber', noDesc, 'Every product has a description', '{n} product(s) have no description yet', 'nodesc'),
    row('lang', 'ic-amber', noAr, 'Every product has an Arabic version', '{n} product(s) have no Arabic version yet. Open one and press "Translate from English"', 'noar')
  ].join('') || '<p class="muted">Nothing to check.</p>';

  root.querySelectorAll('[data-gap]').forEach((a) => a.addEventListener('click', () => sessionStorage.setItem('pioneer_gap', a.dataset.gap)));
  const who = (l) => (l.user_email === profile.email ? 'You' : esc((l.user_email || 'Someone').split('@')[0]));
  $('#act', root).innerHTML = log.length ? `<ul class="timeline">${log.map((l) => `<li><span class="dot"></span><div><b>${who(l)}</b> ${VERB[l.action] || esc(l.action)} ${WHAT[l.entity] || esc(l.entity)} <b>${esc(l.label || '')}</b><small>${ago(l.created_at)}</small></div></li>`).join('')}</ul>` : '<p class="muted">Nothing yet. Changes you make will be listed here.</p>';

  // Website visitors (admins only): live numbers from /api/analytics.
  const vt = $('#visitors-tile', root);
  if (profile.role !== 'admin') { vt.remove(); return; }
  const GA_URL = import.meta.env.VITE_GA_REPORT_URL || 'https://analytics.google.com/analytics/web/#/a419248292p568158318/reports/intelligenthome';
  const links = `<a class="btn" href="${esc(GA_URL)}" target="_blank" rel="noopener">Open Google Analytics ↗</a>`;
  const fail = (msg) => { vt.querySelector('b').textContent = '–'; $('#ga', root).innerHTML = `<div class="card"><h2>Website visitors</h2><p class="muted">${esc(msg)}</p>${links}</div>`; };
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/analytics', { headers: { authorization: `Bearer ${session?.access_token || ''}` } });
    if (r.status === 501) return fail('Visitor numbers are not switched on yet. They are available in Google Analytics.');
    const d = await r.json();
    if (!r.ok) return fail(`Could not load visitor numbers right now (${d.error || r.status}). They are still in Google Analytics.`);
    const n = (v) => Number(v || 0).toLocaleString();
    vt.querySelector('b').textContent = n(d.totals.users);
    const max = Math.max(1, ...d.daily.map((x) => x.users));
    const bars = d.daily.map((x) => `<i style="height:${Math.max(3, Math.round((x.users / max) * 100))}%" title="${esc(x.date)}: ${x.users} visitor(s)"></i>`).join('');
    const bar = (items, k, v, fmt) => {
      const top = Math.max(1, ...items.map((i) => Number(i[v])));
      return items.length ? items.slice(0, 6).map((i) => `<div class="hb"><span>${esc(fmt(i[k]))}</span><div><i style="width:${Math.round((Number(i[v]) / top) * 100)}%"></i></div><b>${n(i[v])}</b></div>`).join('') : '<p class="muted">Nothing yet.</p>';
    };
    const label = { product_view: 'Looked at a product', add_to_cart: 'Added something to the cart', enquiry_whatsapp: 'Sent an enquiry on WhatsApp', enquiry_email: 'Sent an enquiry by email', contact_click: 'Tapped call or contact', search: 'Searched the site' };
    const ev = d.events.map((e) => ({ ...e, event: label[e.event] || e.event })).sort((a, b) => b.count - a.count);
    $('#ga', root).innerHTML = `
      <h2 class="dash-h">Your website visitors <small>last 4 weeks</small></h2>
      <div class="dash-visit">
        <div class="card visit-main"><div class="big-nums">
            <div><b>${n(d.totals.users)}</b><span>people visited</span></div>
            <div><b>${n(d.totals.views)}</b><span>pages viewed</span></div>
            <div><b>${d.realtime == null ? '–' : n(d.realtime)}</b><span>on the site right now</span></div></div>
          <div class="spark" role="img" aria-label="Visitors per day">${bars}</div><small class="muted">Each bar is one day.</small></div>
        <div class="card"><h2>Most visited pages</h2>${bar(d.pages, 'page', 'views', pageName)}</div>
        <div class="card"><h2>How people find you</h2>${bar(d.channels, 'channel', 'sessions', (c) => channelName[c] || c)}</div>
        <div class="card"><h2>What visitors did</h2>${bar(ev, 'event', 'count', (x) => x)}<div style="margin-top:10px">${links}</div></div>
      </div>`;
  } catch (e) { fail('Could not load visitor numbers right now. They are still in Google Analytics.'); }
}
