// Loads the live catalogue (managed in /admin) from Supabase and swaps it into the
// CATEGORIES / PRODUCTS arrays IN PLACE, so every existing page keeps working unchanged.
// If Supabase is not configured, unreachable, or returns nothing, the bundled static
// catalogue in products.js stays as the fallback.
// main.js builds pages with template strings, so neutralise markup characters in admin-entered text.
const t = (v) => (v == null ? v : String(v).replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
const marks = (v) => String(v).replace(/"/g, '″').replace(/'/g, '′');
const strip = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export async function loadRemoteCatalog(client, CATEGORIES, PRODUCTS) {
  if (!client) return false;
  const [c, p] = await Promise.all([
    client.from('categories').select('*').eq('is_active', true).order('sort_order').order('name'),
    client.from('products').select('*, product_variants(*)').eq('status', 'published').order('sort_order').order('name').limit(5000)
  ]);
  if (c.error || p.error || !c.data?.length) return false;

  const byId = Object.fromEntries(c.data.map((x) => [x.id, x]));
  const keyOf = (row) => row.legacy_id || row.id;          // keep old ids so saved carts still match
  const tops = c.data.filter((x) => !x.parent_id || !byId[x.parent_id]);
  const rootOf = (x) => (x.parent_id && byId[x.parent_id] ? byId[x.parent_id] : x);

  const cats = tops.map((x) => ({
    id: keyOf(x), name: t(x.name), slug: x.slug, oldSlug: x.old_slug || undefined, coverImage: t(x.cover_image || '/cover.webp'),
    icon: x.icon, tagline: t(x.tagline) || '', description: t(x.description) || '', accent: x.accent || '#b91c1c',
    seoTitle: x.seo_title, seoDescription: x.seo_description, itemCount: 0,
    ar: { name: t(x.name_ar) || '', tagline: t(x.tagline_ar) || '', description: t(x.description_ar) || '', seoTitle: x.seo_title_ar || '', seoDescription: x.seo_description_ar || '' },
    subs: c.data.filter((s) => s.parent_id === x.id).map((s) => ({ id: s.id, name: t(s.name), slug: s.slug, ar: { name: t(s.name_ar) || '' } }))
  }));
  const catByKey = Object.fromEntries(cats.map((x) => [x.id, x]));

  const prods = p.data.filter((x) => x.category_id && byId[x.category_id]).map((x) => {
    const cat = byId[x.category_id], root = rootOf(cat);
    const variants = (x.product_variants || []).filter((v) => v.is_active).sort((a, b) => a.sort_order - b.sort_order)
      // quote marks (4", 6') would break the cart buttons, so show them as inch / foot signs
      .map((v) => ({ name: t(marks(v.name)), attrs: Object.entries(v.attributes || {}).map(([k, val]) => [t(k), t(marks(val))]), sku: v.sku, availability: v.availability, image: v.image_url, price: v.price }));
    const out = {
      id: keyOf(x), catId: keyOf(root), subId: root.id !== cat.id ? cat.id : null, name: t(x.name), spec: t(x.spec) || '',
      unit: x.unit || 'Unit', minOrder: x.min_order || '1 Unit', image: t(x.images?.[0] || '/cover.webp'), images: x.images || [],
      badge: t(x.brand || x.name), featured: !!x.is_featured, desc: t(strip(x.description) || x.spec || ''), descHtml: x.description || '',
      specs: x.specs || [], tds: x.tds_url || null, slug: x.slug,
      ar: { name: t(x.name_ar) || '', spec: t(x.spec_ar) || '', descriptionHtml: x.description_ar || '', description: t(strip(x.description_ar)) || '', specs: Array.isArray(x.specs_ar) ? x.specs_ar : [], seoTitle: x.seo_title_ar || '', seoDescription: x.seo_description_ar || '' },
      brand: t(x.brand) || '', seoTitle: x.seo_title || '', seoDescription: x.seo_description || '', variants
    };
    catByKey[out.catId].itemCount++;
    return out;
  });

  CATEGORIES.length = 0; CATEGORIES.push(...cats);
  PRODUCTS.length = 0; PRODUCTS.push(...prods);
  return true;
}
