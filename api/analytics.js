// Vercel serverless function: read-only Google Analytics numbers for the admin dashboard.
// Only signed-in Supabase users with profiles.role = 'admin' get an answer.
// Env (server only): GA4_PROPERTY_ID, GA4_SERVICE_ACCOUNT_JSON, and the Supabase URL + anon key
// (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are reused). No service_role key is needed.
import crypto from 'node:crypto';

const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const PROPERTY = process.env.GA4_PROPERTY_ID;
const EVENTS = ['product_view', 'add_to_cart', 'enquiry_whatsapp', 'enquiry_email', 'contact_click', 'search'];

let cache = { at: 0, data: null };
let tokenCache = { at: 0, token: '' };

const b64 = (b) => Buffer.from(b).toString('base64url');

async function googleToken(sa) {
  if (tokenCache.token && Date.now() - tokenCache.at < 50 * 60 * 1000) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  }));
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${claim}`).sign(sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('Google sign-in failed: ' + (j.error_description || j.error || r.status));
  tokenCache = { at: Date.now(), token: j.access_token };
  return j.access_token;
}

async function isAdmin(authHeader) {
  const jwt = (authHeader || '').replace(/^Bearer\s+/i, '');
  if (!jwt || !SB_URL || !SB_KEY) return false;
  const h = { apikey: SB_KEY, authorization: `Bearer ${jwt}` };
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: h });
  if (!u.ok) return false;
  const { id } = await u.json();
  const p = await fetch(`${SB_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(id)}&select=role`, { headers: h });
  if (!p.ok) return false;
  const rows = await p.json();
  return rows[0]?.role === 'admin';
}

const rows = (rep) => (rep?.rows || []).map((r) => [...(r.dimensionValues || []).map((d) => d.value), ...(r.metricValues || []).map((m) => Number(m.value))]);   // totals have no dimension columns

async function load(token) {
  const base = `https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}`;
  const call = (path, body) => fetch(`${base}:${path}`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body)
  }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || `GA error ${r.status}`); return j; });
  const range = [{ startDate: '28daysAgo', endDate: 'today' }];
  // The 29 days before these, to show whether each number went up or down.
  const before = [{ startDate: '57daysAgo', endDate: '29daysAgo' }];
  const KPI = ['activeUsers', 'sessions', 'screenPageViews', 'newUsers', 'engagementRate', 'userEngagementDuration'].map((name) => ({ name }));
  const eventFilter = { filter: { fieldName: 'eventName', inListFilter: { values: EVENTS } } };
  const top = (dimension, metric, limit, dimensionFilter) => ({ dateRanges: range, dimensions: [{ name: dimension }], metrics: [{ name: metric }],
    orderBys: [{ metric: { metricName: metric }, desc: true }], limit, ...(dimensionFilter ? { dimensionFilter } : {}) });
  const path = (matchType, value) => ({ filter: { fieldName: 'pagePath', stringFilter: { matchType, value } } });
  const [batch, rt, more, extra] = await Promise.all([
    call('batchRunReports', { requests: [
      { dateRanges: range, metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }] },
      { dateRanges: range, dimensions: [{ name: 'date' }], metrics: [{ name: 'activeUsers' }], orderBys: [{ dimension: { dimensionName: 'date' } }] },
      { dateRanges: range, dimensions: [{ name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }], orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 8 },
      { dateRanges: range, dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 8 },
      { dateRanges: range, dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }],
        dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: EVENTS } } } }
    ] }),
    call('runRealtimeReport', { metrics: [{ name: 'activeUsers' }] }).catch(() => null),
    // Extra figures: if Google rejects one of these, the main numbers still show.
    call('batchRunReports', { requests: [
      { dateRanges: range, metrics: KPI },
      { dateRanges: before, metrics: KPI },
      { dateRanges: before, dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }], dimensionFilter: eventFilter },
      top('deviceCategory', 'sessions', 5),
      top('country', 'activeUsers', 8)
    ] }).catch(() => null),
    call('batchRunReports', { requests: [
      top('city', 'activeUsers', 8),
      top('pagePath', 'screenPageViews', 10, path('CONTAINS', '/product/')),
      { dateRanges: range, metrics: [{ name: 'screenPageViews' }], dimensionFilter: path('FULL_REGEXP', '/ar(/.*)?') }
    ] }).catch(() => null)
  ]);
  const [now, prev, prevEvents, devices, countries] = more?.reports || [];
  const [cities, products, arabic] = extra?.reports || [];
  const kpi = (rep) => { const v = rows(rep)[0] || []; return { users: v[0] || 0, sessions: v[1] || 0, views: v[2] || 0, newUsers: v[3] || 0, engagementRate: v[4] || 0, seconds: v[5] || 0 }; };
  const named = (rep) => rows(rep).map(([name, value]) => ({ name, value }));
  const [tot, daily, pages, channels, events] = batch.reports;
  const t = rows(tot)[0] || [0, 0, 0];
  return {
    totals: { users: t[0], sessions: t[1], views: t[2] },
    daily: rows(daily).map(([d, n]) => ({ date: d, users: n })),
    pages: rows(pages).map(([p, n]) => ({ page: p, views: n })),
    channels: rows(channels).map(([c, n]) => ({ channel: c, sessions: n })),
    events: rows(events).map(([e, n]) => ({ event: e, count: n })),
    realtime: rt ? Number(rt.rows?.[0]?.metricValues?.[0]?.value || 0) : null,
    kpis: now ? { now: kpi(now), before: kpi(prev) } : null,
    eventsBefore: rows(prevEvents).map(([e, n]) => ({ event: e, count: n })),
    devices: named(devices), countries: named(countries), cities: named(cities),
    products: rows(products).map(([p, n]) => ({ page: p, views: n })),
    arabicViews: arabic ? (rows(arabic)[0]?.[0] || 0) : null,
    updated: new Date().toISOString()
  };
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  try {
    if (!PROPERTY || !process.env.GA4_SERVICE_ACCOUNT_JSON) return res.status(501).json({ error: 'not_configured' });
    if (!(await isAdmin(req.headers.authorization))) return res.status(403).json({ error: 'forbidden' });
    if (cache.data && Date.now() - cache.at < 5 * 60 * 1000) return res.status(200).json(cache.data);
    const sa = JSON.parse(process.env.GA4_SERVICE_ACCOUNT_JSON);
    const data = await load(await googleToken(sa));
    cache = { at: Date.now(), data };
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
}
