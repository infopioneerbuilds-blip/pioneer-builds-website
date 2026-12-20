// Page addresses for products (/product/<slug>). Shared by the browser and the build step so both agree.
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

// Gives every product a unique slug in place. Admin-set slugs are kept; products without one
// (the bundled catalogue) get one from their name. Duplicates get -2, -3, ...
export function assignProductSlugs(products) {
  const seen = new Set();
  for (const p of products) {
    const base = slugify(p.slug) || slugify(p.enName || p.name) || 'product';
    let s = base, i = 2;
    while (seen.has(s)) s = `${base}-${i++}`;
    p.slug = s; seen.add(s);
  }
}
export const productPath = (p) => `/product/${p.slug}`;
