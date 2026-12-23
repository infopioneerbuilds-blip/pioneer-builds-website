// Merges option lists whose names differ only by capitals or spaces ("Size" and "SIZE").
// The first normally-written name is kept; values are combined; products' saved variations are renamed to match.
// Preview:  node --env-file=.env.local scripts/merge-options.mjs        Apply: add --apply
import { createClient } from '@supabase/supabase-js';
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const apply = process.argv.includes('--apply');
const key = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();
const must = (r) => { if (r.error) throw r.error; return r.data; };

const types = must(await db.from('variation_types').select('*'));
const variants = must(await db.from('product_variants').select('id,attributes'));
const groups = Object.values(types.reduce((m, t) => ((m[key(t.name)] ||= []).push(t), m), {})).filter((g) => g.length > 1);
for (const g of groups) {
  const keep = g.find((t) => t.name !== t.name.toUpperCase()) || g[0];
  const extra = g.filter((t) => t !== keep);
  const values = [...new Map([keep, ...extra].flatMap((t) => t.values || []).map((v) => [key(v), v])).values()];
  console.log(`keep "${keep.name}": ${values.join(', ')}  (remove ${extra.map((t) => `"${t.name}"`).join(', ')})`);
  if (!apply) continue;
  must(await db.from('variation_types').update({ values }).eq('id', keep.id));
  for (const v of variants) {
    const entries = Object.entries(v.attributes || {});
    if (!entries.some(([k]) => key(k) === key(keep.name) && k !== keep.name)) continue;
    const attributes = Object.fromEntries(entries.map(([k, val]) => [key(k) === key(keep.name) ? keep.name : k, val]));
    must(await db.from('product_variants').update({ attributes }).eq('id', v.id));
    v.attributes = attributes;
  }
  for (const t of extra) must(await db.from('variation_types').delete().eq('id', t.id));
}
console.log(groups.length ? (apply ? 'Merged.' : 'Preview only. Run again with --apply to merge.') : 'No duplicate names.');
