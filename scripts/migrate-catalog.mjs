// One-off import of the static catalogue (src/data/products.js) into Supabase.
// Usage (service-role key stays on your machine, never in the browser):
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-catalog.mjs
// Re-running is safe: rows are matched on legacy_id and updated in place.
import { createClient } from '@supabase/supabase-js';
import { CATEGORIES, PRODUCTS } from '../src/data/products.js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const slugify = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const catRows = CATEGORIES.map((c, i) => ({
  legacy_id: c.id, name: c.name, slug: c.slug, old_slug: c.oldSlug || null,
  tagline: c.tagline, description: c.description, cover_image: c.coverImage,
  icon: c.icon, accent: c.accent, sort_order: i, is_active: true
}));
let r = await db.from('categories').upsert(catRows, { onConflict: 'legacy_id' }).select('id, legacy_id');
if (r.error) throw r.error;
const catId = Object.fromEntries(r.data.map(c => [c.legacy_id, c.id]));
console.log(`categories: ${r.data.length}`);

const used = new Set();
const prodRows = PRODUCTS.map((p, i) => {
  let slug = slugify(p.name);
  if (used.has(slug)) slug = `${slug}-${p.id.split('-').pop()}`;
  used.add(slug);
  return {
    legacy_id: p.id, category_id: catId[p.catId] || null, name: p.name, slug,
    brand: p.badge && p.badge !== p.name ? p.badge : null,
    spec: p.spec || null, description: p.desc ? `<p>${p.desc}</p>` : null,
    unit: p.unit || 'Unit', min_order: p.minOrder || '1 Unit',
    images: p.image ? [p.image] : [], status: 'published',
    is_featured: !!p.featured, sort_order: i
  };
});
for (let i = 0; i < prodRows.length; i += 100) {
  const { error } = await db.from('products').upsert(prodRows.slice(i, i + 100), { onConflict: 'legacy_id' });
  if (error) throw error;
}
console.log(`products: ${prodRows.length}`);
