import { supabase } from '../lib/supabase.js';
import { esc, $ } from './ui.js';

export async function fetchAnalytics() {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch('/api/analytics', { headers: { authorization: `Bearer ${session?.access_token || ''}` } });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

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

export async function analyticsView(root, profile) {
  root.innerHTML = `<div class="top"><h1>Analytics</h1><span class="muted">Your website visitors, last 4 weeks</span></div><div id="ga"><div class="card">Loading...</div></div>`;
  if (profile.role !== 'admin') { $('#ga', root).innerHTML = '<div class="card">Only admins can see visitor numbers.</div>'; return; }
  const GA_URL = import.meta.env.VITE_GA_REPORT_URL || 'https://analytics.google.com/analytics/web/#/a419248292p568158318/reports/intelligenthome';
  const links = `<a class="btn" href="${esc(GA_URL)}" target="_blank" rel="noopener">Open Google Analytics ↗</a>`;
  const fail = (msg) => { $('#ga', root).innerHTML = `<div class="card"><h2>Website visitors</h2><p class="muted">${esc(msg)}</p>${links}</div>`; };
  try {
    const res = await fetchAnalytics();
    if (res.status === 501) return fail('Visitor numbers are not switched on yet. They are available in Google Analytics.');
    if (!res.ok) return fail(`Could not load visitor numbers right now (${res.data.error || res.status}). They are still in Google Analytics.`);
    const d = res.data;
    const n = (v) => Number(v || 0).toLocaleString();
    const max = Math.max(1, ...d.daily.map((x) => x.users));
    const bars = d.daily.map((x) => `<i style="height:${Math.max(3, Math.round((x.users / max) * 100))}%" title="${esc(x.date)}: ${x.users} visitor(s)"></i>`).join('');
    const bar = (items, k, v, fmt) => {
      const top = Math.max(1, ...items.map((i) => Number(i[v])));
      return items.length ? items.slice(0, 15).map((i) => `<div class="hb"><span>${esc(fmt(i[k]))}</span><div><i style="width:${Math.round((Number(i[v]) / top) * 100)}%"></i></div><b>${n(i[v])}</b></div>`).join('') : '<p class="muted">Nothing yet.</p>';
    };
    const label = { product_view: 'Looked at a product', add_to_cart: 'Added something to the cart', enquiry_whatsapp: 'Sent an enquiry on WhatsApp', enquiry_email: 'Sent an enquiry by email', contact_click: 'Tapped call or contact', search: 'Searched the site' };
    const ev = d.events.map((e) => ({ ...e, event: label[e.event] || e.event })).sort((a, b) => b.count - a.count);
    $('#ga', root).innerHTML = `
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
