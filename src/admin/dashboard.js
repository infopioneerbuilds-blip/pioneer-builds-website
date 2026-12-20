import { supabase } from '../lib/supabase.js';
import { esc, $, toast, refreshSite } from './ui.js';



export async function dashboardView(root, profile) {
  root.innerHTML = `<div class="top"><h1>Dashboard</h1></div>
    <div class="kpis" id="cat-kpis"></div>
    <div id="ga"><div class="card">Loading analytics...</div></div>
    <div class="card"><h2>Catalogue health</h2><div id="health">Loading...</div></div>
    <div class="card"><h2>Recent activity</h2><div id="act">Loading...</div></div>
    <div class="card"><h2>Website pages</h2>
      <p class="muted">Changes show on the website within seconds. The copy that Google reads (page text, sitemap) is rebuilt automatically a minute or two after you stop editing. You can also do it now.</p>
      <button class="btn" id="refresh-site">Refresh website pages now</button></div>`;

  $('#refresh-site', root).onclick = async () => {
    const st = await refreshSite(true);
    toast(st === 200 ? 'Rebuild started. It finishes in about a minute.' : st === 202 ? 'A rebuild was started a moment ago.' : st === 501 ? 'Automatic rebuild is not switched on yet.' : 'Could not start the rebuild.');
  };
  const count = (t, f) => { let q = supabase.from(t).select('id', { count: 'exact', head: true }); if (f) q = f(q); return q.then((r) => r.count || 0); };
  const [nProd, nPub, nCat, nVar, noPhoto, noDesc, log] = await Promise.all([
    count('products'), count('products', (q) => q.eq('status', 'published')), count('categories'), count('product_variants'),
    count('products', (q) => q.eq('images', '{}')), count('products', (q) => q.or('description.is.null,description.eq.')),
    supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(10).then((r) => r.data || [])
  ]);
  $('#cat-kpis', root).innerHTML = [['Products', nProd], ['Published', nPub], ['Categories', nCat], ['Variations', nVar]]
    .map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('');
  $('#health', root).innerHTML = `<p>${noPhoto ? `<b>${noPhoto}</b> product(s) have no photo.` : '✓ All products have photos.'}<br>${noDesc ? `<b>${noDesc}</b> product(s) have no description.` : '✓ All products have descriptions.'}</p>`;
  $('#act', root).innerHTML = log.length ? `<table>${log.map((l) => `<tr><td class="muted nowrap">${new Date(l.created_at).toLocaleString()}</td><td>${esc(l.user_email || '')}</td><td>${esc(l.action)} ${esc(l.entity)}</td><td>${esc(l.label || '')}</td></tr>`).join('')}</table>` : '<p class="muted">Nothing yet.</p>';

  // Website analytics: live numbers from /api/analytics (admins only), with a link to Google Analytics.
  if (profile.role !== 'admin') { $('#ga', root).innerHTML = ''; return; }
  const GA_URL = import.meta.env.VITE_GA_REPORT_URL || 'https://analytics.google.com/analytics/web/#/a419248292p568158318/reports/intelligenthome';
  const GA_RT = GA_URL.replace('/reports/intelligenthome', '/realtime/overview');
  const links = `<div class="row auto"><a class="btn pri" href="${esc(GA_URL)}" target="_blank" rel="noopener">Open Google Analytics ↗</a>
    <a class="btn" href="${esc(GA_RT)}" target="_blank" rel="noopener">Realtime ↗</a></div>`;
  const fail = (msg) => { $('#ga', root).innerHTML = `<div class="card"><h2>Website analytics</h2><p class="muted">${esc(msg)}</p>${links}</div>`; };
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/analytics', { headers: { authorization: `Bearer ${session?.access_token || ''}` } });
    if (r.status === 501) return fail('Live numbers are not switched on yet. Visitors and enquiry events are in Google Analytics.');
    const d = await r.json();
    if (!r.ok) return fail(`Could not load live numbers (${d.error || r.status}). They are still in Google Analytics.`);
    const n = (v) => Number(v || 0).toLocaleString();
    const max = Math.max(1, ...d.daily.map((x) => x.users));
    const bars = d.daily.map((x, i) => `<rect x="${i * 14}" y="${60 - Math.round((x.users / max) * 56)}" width="10" height="${Math.max(1, Math.round((x.users / max) * 56))}" rx="2" fill="currentColor"><title>${esc(x.date)}: ${x.users}</title></rect>`).join('');
    const list = (items, k, v) => items.length ? `<table>${items.map((i) => `<tr><td>${esc(i[k])}</td><td class="nowrap"><b>${n(i[v])}</b></td></tr>`).join('')}</table>` : '<p class="muted">No data yet.</p>';
    const label = { product_view: 'Product views', add_to_cart: 'Added to cart', enquiry_whatsapp: 'WhatsApp enquiries', enquiry_email: 'Email enquiries', contact_click: 'Phone / contact clicks', search: 'Searches' };
    const ev = d.events.map((e) => ({ ...e, event: label[e.event] || e.event })).sort((a, b) => b.count - a.count);
    $('#ga', root).innerHTML = `<div class="kpis">
        <div class="kpi"><b>${n(d.totals.users)}</b><span>Visitors (28 days)</span></div>
        <div class="kpi"><b>${n(d.totals.sessions)}</b><span>Sessions</span></div>
        <div class="kpi"><b>${n(d.totals.views)}</b><span>Page views</span></div>
        <div class="kpi"><b>${d.realtime == null ? '–' : n(d.realtime)}</b><span>Online now</span></div></div>
      <div class="card"><h2>Visitors per day</h2><svg viewBox="0 0 ${Math.max(14, d.daily.length * 14)} 62" width="100%" height="80" preserveAspectRatio="none" style="color:var(--accent,#c8102e)" role="img" aria-label="Visitors per day">${bars}</svg></div>
      <div class="grid2"><div class="card"><h2>Top pages</h2>${list(d.pages, 'page', 'views')}</div>
        <div class="card"><h2>Where visitors come from</h2>${list(d.channels, 'channel', 'sessions')}</div></div>
      <div class="card"><h2>Enquiry activity</h2>${list(ev, 'event', 'count')}${links}</div>`;
  } catch (e) { fail('Could not load live numbers. They are still in Google Analytics.'); }
}
