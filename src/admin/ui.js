import { sanitizeHtml } from '../lib/sanitize.js';
import { supabase } from '../lib/supabase.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const slugify = (s) => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function toast(msg, bad = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// Modal: returns { el, close }. `html` is trusted markup built with esc().
export function modal(html) {
  const o = document.createElement('div');
  o.className = 'overlay';
  o.innerHTML = `<div class="modal">${html}</div>`;
  document.body.appendChild(o);
  const close = () => o.remove();
  o.addEventListener('mousedown', (e) => { if (e.target === o) close(); });
  return { el: o.firstElementChild, close };
}

export function confirmBox(message, okLabel = 'Delete') {
  return new Promise((resolve) => {
    const m = modal(`<h2>Please confirm</h2><p>${esc(message)}</p>
      <div class="acts"><button class="btn" data-no>Cancel</button><button class="btn pri" data-ok>${esc(okLabel)}</button></div>`);
    $('[data-no]', m.el).onclick = () => { m.close(); resolve(false); };
    $('[data-ok]', m.el).onclick = () => { m.close(); resolve(true); };
  });
}

export async function logActivity(action, entity, entityId, label) {
  const { data: { user } } = await supabase.auth.getUser();
  await supabase.from('activity_log').insert({ user_id: user?.id, user_email: user?.email, action, entity, entity_id: String(entityId ?? ''), label });
  scheduleSiteRefresh();
}

// ---- Keep the search-engine copy of the site fresh: after catalogue changes, ask the server to
// rebuild the site. Edits within 90 seconds are batched into one rebuild.
let refreshTimer = null, refreshDirty = false;
export function scheduleSiteRefresh() {
  refreshDirty = true;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refreshSite(), 90000);
}
export async function refreshSite(manual = false) {
  if (!refreshDirty && !manual) return null;
  refreshDirty = false; clearTimeout(refreshTimer);
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const r = await fetch('/api/refresh-pages', { method: 'POST', keepalive: true, headers: { authorization: `Bearer ${session?.access_token || ''}` } });
    return r.status;
  } catch { return null; }
}
window.addEventListener('pagehide', () => { if (refreshDirty) refreshSite(); });

// ---- Images: resize + convert to WebP in the browser, then upload to the "catalog" bucket
export async function toWebp(file, maxSide = 1600, quality = 0.85) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not convert image'))), 'image/webp', quality));
}

// Opens the photo editor (crop / rotate / adjust) first, unless opts.edit is false.
// opts: { aspect: NaN|number, position: '(2 of 4)' }. A skipped photo throws an error with .cancelled = true.
export async function uploadImage(file, folder = 'products', opts = {}) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(`"${file.name}" must be JPEG, PNG or WebP`);
  if (file.size > 15 * 1024 * 1024) throw new Error(`"${file.name}" is over 15 MB`);
  let source = file;
  if (opts.edit !== false) {
    const { editImage } = await import('./cropper.js');
    source = await editImage(file, { aspect: opts.aspect ?? NaN, position: opts.position || '' });
    if (!source) { const e = new Error('Photo skipped'); e.cancelled = true; throw e; }
    toast('Uploading photo...');
  }
  const blob = await toWebp(source);
  const path = `${folder}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage.from('catalog').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000' });
  if (error) throw error;
  return supabase.storage.from('catalog').getPublicUrl(path).data.publicUrl;
}

export async function uploadPdf(file, folder = 'datasheets') {
  if (file.type !== 'application/pdf') throw new Error('Data sheet must be a PDF');
  if (file.size > 15 * 1024 * 1024) throw new Error('PDF is over 15 MB');
  const path = `${folder}/${crypto.randomUUID()}.pdf`;
  const { error } = await supabase.storage.from('catalog').upload(path, file, { contentType: 'application/pdf' });
  if (error) throw error;
  return supabase.storage.from('catalog').getPublicUrl(path).data.publicUrl;
}

// ---- Rich text: minimal editor + allow-list sanitiser (output is rendered on the public site)
export { sanitizeHtml };

export function richText(initial = '', placeholder = 'Describe the product...') {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="rte-bar">
      <button type="button" class="btn sm" data-c="bold"><b>B</b></button>
      <button type="button" class="btn sm" data-c="italic"><i>I</i></button>
      <button type="button" class="btn sm" data-c="insertUnorderedList">&bull; List</button>
      <button type="button" class="btn sm" data-c="formatBlock" data-v="h3">Heading</button>
      <button type="button" class="btn sm" data-c="createLink">Link</button>
    </div><div class="rte" contenteditable="true" data-ph="${esc(placeholder)}"></div>`;
  const ed = $('.rte', wrap);
  ed.innerHTML = sanitizeHtml(initial);
  $$('[data-c]', wrap).forEach((b) => b.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const c = b.dataset.c;
    if (c === 'createLink') { const u = prompt('Link address (https://...)'); if (u) document.execCommand(c, false, u); }
    else document.execCommand(c, false, b.dataset.v || null);
  }));
  ed.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  return { el: wrap, get value() { return sanitizeHtml(ed.innerHTML); }, setHtml(h) { ed.innerHTML = sanitizeHtml(h || ''); } };
}

// ---- Arabic: Gemini translation through /api/translate (keys stay on the server).
// items: [{ id, text, html? }] -> { id: arabicText }. Throws a readable Error when it cannot translate.
export async function translateToArabic(items) {
  const list = items.filter((i) => i && String(i.text || '').trim());
  if (!list.length) return {};
  const { data: { session } } = await supabase.auth.getSession();
  let r;
  try {
    r = await fetch('/api/translate', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ items: list }) });
  } catch { throw new Error('Could not reach the translation service. Check your internet connection.'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 501) throw new Error('Automatic Arabic is not switched on yet. Ask your developer to add the Gemini key in Vercel.');
  if (r.status === 403) throw new Error('Your account is not allowed to translate.');
  if (!r.ok) throw new Error('Translation failed. You can type the Arabic yourself and try again later.');
  return j.translations || {};
}

export function csvEscape(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(Boolean)) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some(Boolean)) rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), (r[i] ?? '').trim()])));
}
export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
