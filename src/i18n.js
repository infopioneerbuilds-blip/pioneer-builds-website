// Arabic support. The site is served in two languages from two address spaces:
//   English: /, /categories, /product/<slug> ...      Arabic: /ar, /ar/categories, /ar/product/<slug> ...
// The language is fixed per page load (the toggle navigates to the other address), so
// nothing here needs to re-render live. No DOM access at import time: the build step uses it too.
import { AR_UI, AR_CATS, AR_PRODUCTS, translateSpec } from './data/ar.js';

export const detectLang = (pathname) => (pathname === '/ar' || String(pathname).startsWith('/ar/') ? 'ar' : 'en');
export const LANG = typeof window !== 'undefined' ? detectLang(window.location.pathname) : 'en';
export const isAr = () => LANG === 'ar';

// '/ar/category/x' -> '/category/x'   '/ar' -> '/'
export const stripLang = (p) => (p === '/ar' ? '/' : String(p).startsWith('/ar/') ? p.slice(3) : p);
// '/category/x' -> '/ar/category/x'   '/' -> '/ar'
export const withLang = (p, lang = LANG) => (lang === 'ar' ? (p === '/' ? '/ar' : `/ar${p}`) : p);

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
// "View Hand Tools", "Remove Black Sand": a known lead-in followed by a name that is already Arabic.
const PREFIX = [['View ', 'عرض '], ['Remove ', 'إزالة '], ['More in ', 'المزيد في ']];
const byPrefix = (k) => { for (const [en, ar] of PREFIX) if (k.startsWith(en) && k.length > en.length) return ar + (AR_UI[k.slice(en.length)] || k.slice(en.length)); return null; };

// ---- Static text ---------------------------------------------------------------
export function tr(s) {
  if (!isAr()) return s;
  return AR_UI[norm(s)] || s;
}
// Same, for a language chosen explicitly (used by the build step and structured data).
export const trLang = (s, lang) => (lang === 'ar' ? (AR_UI[norm(s)] || s) : s);

// tr with {placeholders}:  trf('Added "{name}" to your Cart!', { name })
export function trf(s, vars = {}) {
  const t = isAr() ? (AR_UI[norm(s)] || s) : s;
  return t.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]));
}

// Translates every piece of text inside a rendered element (text, and a few attributes).
// A block that holds only text and <br> is matched as one sentence so wrapped copy still matches.
const ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
export function translateTree(root, collect) {
  if (!isAr() && !collect) return;
  const look = (raw) => {
    const k = norm(raw);
    if (!k || !/[A-Za-z]/.test(k)) return null;
    if (collect) { collect.add(k); return null; }
    return AR_UI[k] || byPrefix(k);
  };
  const walk = (el) => {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'svg'].includes(el.tagName)) return;
    if (el.hasAttribute && el.hasAttribute('data-no-translate')) return;
    for (const a of ATTRS) {
      if (el.hasAttribute && el.hasAttribute(a)) { const t = look(el.getAttribute(a)); if (t) el.setAttribute(a, t); }
    }
    if (el.tagName === 'TEXTAREA') return;   // what the visitor types is theirs
    const kids = [...el.childNodes];
    const plain = kids.every((k) => k.nodeType === 3 || (k.nodeType === 1 && k.tagName === 'BR'));
    if (plain && kids.some((k) => k.nodeType === 3 && k.nodeValue.trim())) {
      const joined = kids.map((k) => (k.nodeType === 3 ? k.nodeValue : ' ')).join('');
      const t = look(joined);
      if (t) { el.textContent = t; return; }
    }
    for (const k of kids) {
      if (k.nodeType === 3) {
        const t = look(k.nodeValue);
        if (t) k.nodeValue = k.nodeValue.replace(k.nodeValue.trim(), t);
      } else if (k.nodeType === 1) walk(k);
    }
  };
  walk(root);
}

// ---- Catalogue ------------------------------------------------------------------
// Swaps the catalogue text into Arabic, in place. Order of preference per field:
// Arabic saved in the admin (item.ar) > bundled Arabic (ar.js) > English.
// The English name is kept in enName so URLs (slugs) stay English and stable.
export function localizeCatalog(CATEGORIES, PRODUCTS) {
  for (const c of CATEGORIES) {
    if (c.enName == null) { c.enName = c.name; c.enTagline = c.tagline; c.enDescription = c.description; }
    const a = { ...(AR_CATS[c.id] || {}), ...Object.fromEntries(Object.entries(c.ar || {}).filter(([, v]) => v)) };
    c.name = a.name || c.enName; c.tagline = a.tagline || c.enTagline; c.description = a.description || c.enDescription;
    (c.subs || []).forEach((s) => { if (s.enName == null) s.enName = s.name; s.name = (s.ar && s.ar.name) || (a.subs && a.subs[s.id]) || s.enName; });
  }
  for (const p of PRODUCTS) {
    if (p.enName == null) { p.enName = p.name; p.enSpec = p.spec; p.enDesc = p.desc; p.enDescHtml = p.descHtml; p.enSpecs = p.specs; p.enSeoTitle = p.seoTitle; p.enSeoDescription = p.seoDescription; }
    const b = AR_PRODUCTS[p.id] || {};
    const a = { ...b, ...Object.fromEntries(Object.entries(p.ar || {}).filter(([, v]) => v && (!Array.isArray(v) || v.length))) };
    p.name = a.name || p.enName;
    p.spec = a.spec || (p.enSpec ? translateSpec(p.enSpec) : p.enSpec);
    p.descHtml = a.descriptionHtml || (a.name || a.description ? '' : p.enDescHtml);
    p.desc = a.description || (a.descriptionHtml ? a.descriptionHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '') || (p.descHtml ? p.enDesc : p.spec);
    if (!a.description && !a.descriptionHtml) { p.descHtml = ''; p.desc = p.spec; }
    p.specs = a.specs && a.specs.length ? a.specs : [];
    p.seoTitle = a.seoTitle || ''; p.seoDescription = a.seoDescription || '';
    p.unit = p.unit; // units are translated at render time (see tr)
  }
}
