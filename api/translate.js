// Vercel serverless function: English -> Arabic translation for the admin (Gemini).
// Only signed-in staff (editor or admin) can call it. The keys never reach the browser.
// Env (server only):
//   GEMINI_API_KEY            primary key
//   GEMINI_API_KEY_FALLBACK   used automatically when the primary one fails or is out of quota
//   GEMINI_MODEL              optional, defaults to gemini-3.5-flash-lite
// Plus the Supabase URL + anon key (the VITE_ ones are reused).
//
// POST { items: [{ id: 'name', text: 'Black Sand', html?: false }, ...] }
//  ->  { translations: { name: 'الرمل الأسود', ... } }
const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const MAX_ITEMS = 30, MAX_CHARS = 20000;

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

const INSTRUCTIONS = `You translate website content for Pioneer Building Materials Trading LLC, a building-materials supplier in Dubai, UAE, from English into Modern Standard Arabic as used by the UAE construction trade.
Rules:
- Keep brand and product-line names in English (Makita, Bosch, Sika, Knauf, Stanley, etc.).
- Keep numbers, sizes and codes as they are (3 m³ becomes 3 م³; keep A142, 50 kg as 50 كجم, 20mm as 20 مم).
- If an item is HTML, keep every tag and attribute exactly and translate only the text between tags.
- Do not add explanations, notes or quotes. Do not invent facts.
- Use natural, professional Arabic, not word-for-word translation.
Reply with JSON only: an object whose keys are the item ids and whose values are the Arabic text.`;

async function callGemini(key, items) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(Object.fromEntries(items.map((i) => [i.id, i.html ? { html: i.text } : i.text]))) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
    })
  });
  if (!r.ok) { const e = new Error(`gemini_${r.status}`); e.status = r.status; throw e; }
  const data = await r.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  const out = JSON.parse(text.replace(/^```json\s*|```$/g, ''));
  const result = {};
  for (const i of items) {
    let v = out[i.id];
    if (v && typeof v === 'object') v = v.html || v.text || '';
    if (typeof v === 'string' && v.trim()) result[i.id] = v.trim();
  }
  return result;
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
    const keys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_FALLBACK].filter(Boolean);
    if (!keys.length) return res.status(501).json({ error: 'not_configured' });
    if (!(await isStaff(req.headers.authorization))) return res.status(403).json({ error: 'forbidden' });

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const items = (Array.isArray(body.items) ? body.items : [])
      .filter((i) => i && typeof i.id === 'string' && typeof i.text === 'string' && i.text.trim())
      .slice(0, MAX_ITEMS).map((i) => ({ id: i.id.slice(0, 60), text: i.text.slice(0, MAX_CHARS), html: !!i.html }));
    if (!items.length) return res.status(200).json({ translations: {} });
    if (items.reduce((n, i) => n + i.text.length, 0) > MAX_CHARS * 2) return res.status(413).json({ error: 'too_long' });

    let lastErr;
    for (const key of keys) {                       // primary first, then the fallback
      try { return res.status(200).json({ translations: await callGemini(key, items) }); }
      catch (e) { lastErr = e; }
    }
    res.status(502).json({ error: String(lastErr?.message || 'translate_failed') });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
}
