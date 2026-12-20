// Vercel serverless function: rebuild the site so the search-engine copy of every page
// (static HTML, sitemap, structured data) reflects the latest catalogue.
// Called by the admin after catalogue changes. Only signed-in staff (editor or admin) can trigger it.
// Env (server only): VERCEL_DEPLOY_HOOK_URL (created in Vercel > Settings > Git > Deploy Hooks),
// plus the Supabase URL + anon key (VITE_ ones are reused).
const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const COOLDOWN_MS = 2 * 60 * 1000;
let last = 0;

async function isStaff(authHeader) {
  const jwt = (authHeader || '').replace(/^Bearer\s+/i, '');
  if (!jwt || !SB_URL || !SB_KEY) return false;
  const h = { apikey: SB_KEY, authorization: `Bearer ${jwt}` };
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: h });
  if (!u.ok) return false;
  const { id } = await u.json();
  const p = await fetch(`${SB_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(id)}&select=role`, { headers: h });
  if (!p.ok) return false;
  const rows = await p.json();
  return ['editor', 'admin'].includes(rows[0]?.role);
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
    if (!process.env.VERCEL_DEPLOY_HOOK_URL) return res.status(501).json({ error: 'not_configured' });
    if (!(await isStaff(req.headers.authorization))) return res.status(403).json({ error: 'forbidden' });
    if (Date.now() - last < COOLDOWN_MS) return res.status(202).json({ status: 'recent' });   // best effort: a rebuild just started
    const r = await fetch(process.env.VERCEL_DEPLOY_HOOK_URL, { method: 'POST' });
    if (!r.ok) return res.status(502).json({ error: `hook_${r.status}` });
    last = Date.now();
    res.status(200).json({ status: 'started' });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
}
