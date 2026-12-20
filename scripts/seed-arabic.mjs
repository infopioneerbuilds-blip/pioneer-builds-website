// Writes the bundled Arabic text (src/data/ar.js) into the Arabic columns of the live catalogue.
// Only fills fields that are still empty, so anything an editor typed or corrected is never overwritten.
// Run once after supabase/arabic.sql:  node --env-file=.env.local scripts/seed-arabic.mjs
import { createClient } from '@supabase/supabase-js';
import { AR_CATS, AR_PRODUCTS, translateSpec } from '../src/data/ar.js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) { console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing'); process.exit(1); }
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let changed = 0;
const cats = await db.from('categories').select('id,legacy_id,name_ar,tagline_ar,description_ar,seo_title_ar,seo_description_ar');
if (cats.error) throw cats.error;
for (const c of cats.data) {
  const a = AR_CATS[c.legacy_id]; if (!a) continue;
  const patch = {};
  if (!c.name_ar && a.name) patch.name_ar = a.name;
  if (!c.tagline_ar && a.tagline) patch.tagline_ar = a.tagline;
  if (!c.description_ar && a.description) patch.description_ar = a.description;
  if (Object.keys(patch).length) { const r = await db.from('categories').update(patch).eq('id', c.id); if (r.error) throw r.error; changed++; }
}

const prods = await db.from('products').select('id,legacy_id,spec,name_ar,spec_ar,description_ar,specs_ar,seo_title_ar,seo_description_ar').limit(5000);
if (prods.error) throw prods.error;
for (const p of prods.data) {
  const a = AR_PRODUCTS[p.legacy_id]; if (!a) continue;
  const patch = {};
  if (!p.name_ar && a.name) patch.name_ar = a.name;
  if (!p.spec_ar) { const s = a.spec || (p.spec ? translateSpec(p.spec) : ''); if (s) patch.spec_ar = s; }
  if (!p.description_ar && a.descriptionHtml) patch.description_ar = a.descriptionHtml;
  if ((!p.specs_ar || !p.specs_ar.length) && a.specs?.length) patch.specs_ar = a.specs;
  if (!p.seo_title_ar && a.seoTitle) patch.seo_title_ar = a.seoTitle;
  if (!p.seo_description_ar && a.seoDescription) patch.seo_description_ar = a.seoDescription;
  if (Object.keys(patch).length) { const r = await db.from('products').update(patch).eq('id', p.id); if (r.error) throw r.error; changed++; }
}
console.log(`Arabic text written to ${changed} rows (${cats.data.length} categories, ${prods.data.length} products checked).`);
