import { supabase } from '../lib/supabase.js';
import { esc, $ } from './ui.js';



export async function dashboardView(root, profile) {
  root.innerHTML = `<div class="top"><h1>Dashboard</h1></div>
    <div class="kpis" id="cat-kpis"></div>
    <div id="ga"><div class="card">Loading analytics...</div></div>
    <div class="card"><h2>Catalogue health</h2><div id="health">Loading...</div></div>
    <div class="card"><h2>Recent activity</h2><div id="act">Loading...</div></div>`;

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

  // Website analytics lives in Google Analytics itself; admins get a direct link to it.
  if (profile.role !== 'admin') { $('#ga', root).innerHTML = ''; return; }
  const GA_URL = import.meta.env.VITE_GA_REPORT_URL || 'https://analytics.google.com/analytics/web/#/a419248292p568158318/reports/intelligenthome';
  const GA_RT = GA_URL.replace('/reports/intelligenthome', '/realtime/overview');
  $('#ga', root).innerHTML = `<div class="card"><h2>Website analytics</h2>
    <p class="muted">Visitors, traffic sources, top pages and enquiry events (product views, add to cart, WhatsApp and email enquiries, phone clicks, searches) are in Google Analytics.</p>
    <div class="row auto"><a class="btn pri" href="${esc(GA_URL)}" target="_blank" rel="noopener">Open Google Analytics ↗</a>
    <a class="btn" href="${esc(GA_RT)}" target="_blank" rel="noopener">Realtime ↗</a></div></div>`;
}
