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

    // ---- headline figures, each compared with the 4 weeks before
    const count = (list, names) => (list || []).filter((e) => names.includes(e.event)).reduce((t, e) => t + e.count, 0);
    const ENQ = ['enquiry_whatsapp', 'enquiry_email', 'contact_click'];
    const enq = count(d.events, ENQ), enqBefore = count(d.eventsBefore, ENQ);
    const k = d.kpis?.now, o = d.kpis?.before;
    const change = (a, b) => {
      if (!b) return '<small class="muted">no earlier data to compare</small>';
      const pc = Math.round(((a - b) / b) * 100);
      return pc ? `<small class="${pc > 0 ? 'up' : 'down'}">${pc > 0 ? '▲' : '▼'} ${Math.abs(pc)}% vs 4 weeks before</small>` : '<small class="muted">same as 4 weeks before</small>';
    };
    const per = (a, b) => (b ? a / b : 0);
    const time = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s` : `${Math.round(sec)}s`);
    const card = (value, title, hint, cmp) => `<div class="card kpi2"><span>${title}</span><b>${value}</b>${cmp || ''}<p>${hint}</p></div>`;
    const cards = k ? [
      card(n(k.users), 'Visitors', 'Different people who came', change(k.users, o.users)),
      card(n(k.newUsers), 'New visitors', 'First time on your website', change(k.newUsers, o.newUsers)),
      card(n(k.sessions), 'Visits', 'One person can visit several times', change(k.sessions, o.sessions)),
      card(n(k.views), 'Pages viewed', 'All pages opened', change(k.views, o.views)),
      card(n(enq), 'Enquiries', 'WhatsApp, email and call taps', change(enq, enqBefore)),
      card(`${(per(enq, k.sessions) * 100).toFixed(1)}%`, 'Visits that enquired', 'Enquiries for every 100 visits', change(per(enq, k.sessions), per(enqBefore, o.sessions))),
      card(time(per(k.seconds, k.users)), 'Time on site', 'Average for each visitor', change(per(k.seconds, k.users), per(o.seconds, o.users))),
      card(per(k.views, k.sessions).toFixed(1), 'Pages per visit', 'How much they look around', change(per(k.views, k.sessions), per(o.views, o.sessions))),
      card(`${Math.round(k.engagementRate * 100)}%`, 'Interested visits', 'Stayed over 10 seconds or did something', change(k.engagementRate, o.engagementRate)),
      card(d.realtime == null ? '–' : n(d.realtime), 'On the site now', 'Last 30 minutes')
    ].join('') : [card(n(d.totals.users), 'Visitors', 'Different people who came'), card(n(d.totals.views), 'Pages viewed', 'All pages opened'), card(n(enq), 'Enquiries', 'WhatsApp, email and call taps'), card(d.realtime == null ? '–' : n(d.realtime), 'On the site now', 'Last 30 minutes')].join('');

    // ---- from looking to asking
    const steps = [['Looked at a product', count(d.events, ['product_view'])], ['Added to cart', count(d.events, ['add_to_cart'])], ['Sent an enquiry', enq]];
    const device = { desktop: 'Computer', mobile: 'Phone', tablet: 'Tablet', 'smart tv': 'TV' };
    const known = (x) => (!x || x === '(not set)' ? 'Not known' : x);
    const languages = d.arabicViews == null ? null : [{ name: 'English pages', value: Math.max(0, d.totals.views - d.arabicViews) }, { name: 'Arabic pages', value: d.arabicViews }];
    const panel = (title, body) => `<div class="card"><h2>${title}</h2>${body}</div>`;
    $('#ga', root).innerHTML = `
      <div class="kpi-grid">${cards}</div>
      <div class="dash-visit">
        <div class="card visit-main"><h2>Visitors each day</h2><div class="spark" role="img" aria-label="Visitors per day">${bars}</div><small class="muted">Each bar is one day. Point at a bar to see the number.</small></div>
        ${panel('From looking to asking', bar(steps.map(([name, value]) => ({ name, value })), 'name', 'value', (x) => x))}
        ${d.products?.length ? panel('Most viewed products', bar(d.products, 'page', 'views', pageName)) : ''}
        ${panel('Most visited pages', bar(d.pages, 'page', 'views', pageName))}
        ${panel('How people find you', bar(d.channels, 'channel', 'sessions', (c) => channelName[c] || c))}
        ${d.devices?.length ? panel('What they use', bar(d.devices, 'name', 'value', (x) => device[x] || x)) : ''}
        ${d.countries?.length ? panel('Countries', bar(d.countries, 'name', 'value', known)) : ''}
        ${d.cities?.length ? panel('Cities', bar(d.cities, 'name', 'value', known)) : ''}
        ${languages ? panel('English or Arabic', bar(languages, 'name', 'value', (x) => x)) : ''}
        ${panel('What visitors did', bar(ev, 'event', 'count', (x) => x) + `<div style="margin-top:10px">${links}</div>`)}
      </div>`;
  } catch (e) { fail('Could not load visitor numbers right now. They are still in Google Analytics.'); }
}
