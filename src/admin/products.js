import { supabase } from '../lib/supabase.js';
import { esc, $, $$, modal, confirmBox, toast, slugify, uploadImage, uploadPdf, richText, logActivity, csvEscape, parseCsv, download, translateToArabic } from './ui.js';

const PAGE = 50;
const STATUSES = ['draft', 'published', 'hidden'];

// ───────────────────────── LIST ─────────────────────────
export async function productsView(root) {
  const q = { page: 0, search: '', cat: '', status: '', gap: sessionStorage.getItem('pioneer_gap') || '' };
  sessionStorage.removeItem('pioneer_gap');
  const { data: cats = [] } = await supabase.from('categories').select('id,name,parent_id').order('sort_order');
  const catName = (id) => { const c = cats.find((x) => x.id === id); if (!c) return '—'; const p = cats.find((x) => x.id === c.parent_id); return p ? `${p.name} › ${c.name}` : c.name; };
  const catOptions = (sel = '') => cats.filter((c) => !c.parent_id).flatMap((p) => [p, ...cats.filter((c) => c.parent_id === p.id)])
    .map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.parent_id ? '   ↳ ' : ''}${esc(c.name)}</option>`).join('');

  root.innerHTML = `<div class="top"><h1>Products</h1><div class="row auto">
      <button class="btn" id="exp">Export CSV</button><button class="btn" id="imp">Import CSV</button>
      <a class="btn pri" href="#/products/new">+ Add product</a></div></div>
    <div class="card"><div class="row">
      <input id="s" placeholder="Search by name or brand..."><select id="c"><option value="">All categories</option>${catOptions()}</select>
      <select id="st"><option value="">All statuses</option>${STATUSES.map((s) => `<option>${s}</option>`).join('')}</select>
      <select id="gap"><option value="">Show: all products</option><option value="nodesc">Only products with no description</option><option value="nophoto">Only products with no photo</option><option value="noar">Only products with no Arabic version</option></select></div></div>
    <div class="card"><div class="row auto" id="bulk" style="display:none;margin-bottom:10px"><b id="bn"></b>
      <button class="btn sm" data-b="published">Publish</button><button class="btn sm" data-b="hidden">Hide</button><button class="btn sm" data-b="draft">Make draft</button>
      <select id="bmove" style="width:auto"><option value="">Move to category...</option>${catOptions()}</select><button class="btn sm dng" data-b="delete">Delete</button></div>
      <div id="tbl">Loading...</div><div class="pager" id="pg"></div></div>`;

  let timer;
  $('#s', root).oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { q.search = e.target.value.trim(); q.page = 0; load(); }, 300); };
  $('#c', root).onchange = (e) => { q.cat = e.target.value; q.page = 0; load(); };
  $('#st', root).onchange = (e) => { q.status = e.target.value; q.page = 0; load(); };
  $('#gap', root).value = q.gap;
  $('#gap', root).onchange = (e) => { q.gap = e.target.value; q.page = 0; load(); };
  $('#exp', root).onclick = exportCsv;
  $('#imp', root).onclick = importCsv;

  function applyFilters(b) {
    if (q.search) { const t = q.search.replace(/[%,()]/g, ' '); b = b.or(`name.ilike.%${t}%,brand.ilike.%${t}%`); }
    if (q.cat) { const ids = [q.cat, ...cats.filter((c) => c.parent_id === q.cat).map((c) => c.id)]; b = b.in('category_id', ids); }
    if (q.status) b = b.eq('status', q.status);
    if (q.gap === 'nodesc') b = b.or('description.is.null,description.eq.');
    if (q.gap === 'nophoto') b = b.eq('images', '{}');
    if (q.gap === 'noar') b = b.is('name_ar', null);
    return b;
  }

  async function load() {
    const from = q.page * PAGE;
    const { data, count, error } = await applyFilters(supabase.from('products').select('id,name,brand,images,status,category_id,is_featured,product_variants(id)', { count: 'exact' }))
      .order('sort_order').order('name').range(from, from + PAGE - 1);
    if (error) return ($('#tbl', root).textContent = error.message);
    $('#tbl', root).innerHTML = data.length ? `<table><tr><th><input type="checkbox" id="all"></th><th></th><th>Name</th><th>Category</th><th>Variations</th><th>Status</th><th></th></tr>
      ${data.map((p) => `<tr data-id="${p.id}"><td><input type="checkbox" class="sel" value="${p.id}"></td>
        <td>${p.images?.[0] ? `<img class="thumb" loading="lazy" src="${esc(p.images[0])}" alt="">` : '<span class="thumb"></span>'}</td>
        <td><a href="#/products/${p.id}"><b>${esc(p.name)}</b></a>${p.is_featured ? ' ★' : ''}<br><span class="muted">${esc(p.brand || '')}</span></td>
        <td>${esc(catName(p.category_id))}</td><td>${p.product_variants?.length || 0}</td>
        <td><span class="tag ${p.status}">${p.status}</span></td>
        <td class="right nowrap"><button class="btn sm" data-dup>Duplicate</button> <a class="btn sm" href="#/products/${p.id}">Edit</a></td></tr>`).join('')}</table>` : '<p class="muted">No products match.</p>';
    const pages = Math.max(1, Math.ceil((count || 0) / PAGE));
    $('#pg', root).innerHTML = `<span class="muted">${count || 0} products</span><button class="btn sm" id="pv" ${q.page === 0 ? 'disabled' : ''}>Prev</button><span>${q.page + 1} / ${pages}</span><button class="btn sm" id="nx" ${q.page + 1 >= pages ? 'disabled' : ''}>Next</button>`;
    $('#pv', root).onclick = () => { q.page--; load(); }; $('#nx', root).onclick = () => { q.page++; load(); };
    const upd = () => { const n = $$('.sel:checked', root).length; $('#bulk', root).style.display = n ? 'flex' : 'none'; $('#bn', root).textContent = `${n} selected`; };
    $$('.sel', root).forEach((c) => (c.onchange = upd));
    const all = $('#all', root); if (all) all.onchange = () => { $$('.sel', root).forEach((c) => (c.checked = all.checked)); upd(); };
    $$('[data-dup]', root).forEach((b) => (b.onclick = () => duplicate(b.closest('tr').dataset.id)));
    upd();
  }

  $$('[data-b]', root).forEach((b) => (b.onclick = async () => {
    const ids = $$('.sel:checked', root).map((c) => c.value);
    if (!ids.length) return;
    const act = b.dataset.b;
    if (act === 'delete') {
      if (!(await confirmBox(`Delete ${ids.length} product(s) and their variations? This cannot be undone.`))) return;
      const { error } = await supabase.from('products').delete().in('id', ids);
      if (error) return toast(error.message, true);
      logActivity('delete', 'product', ids.join(','), `${ids.length} products`);
    } else {
      const { error } = await supabase.from('products').update({ status: act }).in('id', ids);
      if (error) return toast(error.message, true);
      logActivity('update', 'product', ids.join(','), `status → ${act}`);
    }
    toast('Done'); load();
  }));
  $('#bmove', root).onchange = async (e) => {
    const ids = $$('.sel:checked', root).map((c) => c.value);
    if (!e.target.value || !ids.length) return;
    const { error } = await supabase.from('products').update({ category_id: e.target.value }).in('id', ids);
    e.target.value = '';
    if (error) return toast(error.message, true);
    toast('Moved'); load();
  };

  async function duplicate(id) {
    const { data: p } = await supabase.from('products').select('*').eq('id', id).single();
    if (!p) return;
    const { id: _i, legacy_id, created_at, updated_at, ...rest } = p;
    rest.name = `${p.name} (copy)`; rest.slug = `${p.slug}-copy-${Math.random().toString(36).slice(2, 6)}`; rest.status = 'draft';
    const { data, error } = await supabase.from('products').insert(rest).select('id').single();
    if (error) return toast(error.message, true);
    logActivity('create', 'product', data.id, rest.name);
    location.hash = `#/products/${data.id}`;
  }

  async function exportCsv() {
    const { data, error } = await applyFilters(supabase.from('products').select('*')).order('sort_order').limit(5000);
    if (error) return toast(error.message, true);
    const head = ['name', 'category', 'brand', 'spec', 'description', 'unit', 'min_order', 'status', 'featured', 'images', 'slug'];
    const slugOf = (id) => cats.find((c) => c.id === id)?.name || '';
    const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const lines = [head.join(','), ...data.map((p) => [p.name, slugOf(p.category_id), p.brand, p.spec, strip(p.description), p.unit, p.min_order, p.status, p.is_featured, (p.images || []).join('|'), p.slug].map(csvEscape).join(','))];
    download('pioneer-products.csv', lines.join('\n'));
  }

  function importCsv() {
    const m = modal(`<h2>Import products (CSV)</h2>
      <p class="muted">Columns: <b>name</b> (required), category (name), brand, spec, description, unit, min_order, status, featured, images (URLs separated by |).
      Products are matched by <b>slug</b> when given, otherwise created as new. Export first to see the exact format.</p>
      <input type="file" id="f" accept=".csv,text/csv"><div id="res" class="muted" style="margin-top:10px"></div>
      <div class="acts"><button class="btn" data-x>Close</button></div>`);
    $('[data-x]', m.el).onclick = m.close;
    $('#f', m.el).onchange = async (e) => {
      const rows = parseCsv(await e.target.files[0].text());
      const byName = Object.fromEntries(cats.map((c) => [c.name.toLowerCase(), c.id]));
      const out = []; const bad = [];
      rows.forEach((r, i) => {
        if (!r.name) return bad.push(`Row ${i + 2}: missing name`);
        const status = STATUSES.includes(r.status) ? r.status : 'draft';
        out.push({
          name: r.name, slug: r.slug || slugify(r.name), category_id: byName[(r.category || '').toLowerCase()] || null,
          brand: r.brand || null, spec: r.spec || null, description: r.description ? `<p>${esc(r.description)}</p>` : null,
          unit: r.unit || 'Unit', min_order: r.min_order || '1 Unit', status, is_featured: /^(true|yes|1)$/i.test(r.featured || ''),
          images: r.images ? r.images.split('|').map((s) => s.trim()).filter(Boolean) : []
        });
      });
      const seen = new Set(); const uniq = out.filter((o) => (seen.has(o.slug) ? false : seen.add(o.slug)));
      const { error } = await supabase.from('products').upsert(uniq, { onConflict: 'slug' });
      $('#res', m.el).innerHTML = error ? `<span class="err">${esc(error.message)}</span>` : `Imported ${uniq.length} product(s).${bad.length ? '<br>' + bad.map(esc).join('<br>') : ''}`;
      if (!error) { logActivity('create', 'product', '', `CSV import ${uniq.length}`); load(); }
    };
  }

  load();
}

// ───────────────────────── FORM ─────────────────────────
export async function productForm(root, id) {
  root.innerHTML = '<p>Loading...</p>';
  const isNew = id === 'new';
  const [cats, types, prod, vars] = await Promise.all([
    supabase.from('categories').select('id,name,parent_id').order('sort_order').then((r) => r.data || []),
    supabase.from('variation_types').select('*').order('name').then((r) => r.data || []),
    isNew ? { name: '', slug: '', status: 'draft', unit: 'Unit', min_order: '1 Unit', images: [], specs: [], is_featured: false }
      : supabase.from('products').select('*').eq('id', id).single().then((r) => r.data),
    isNew ? [] : supabase.from('product_variants').select('*').eq('product_id', id).order('sort_order').then((r) => r.data || [])
  ]);
  if (!prod) { root.innerHTML = '<p class="err">Product not found.</p>'; return; }

  const state = { images: [...(prod.images || [])], specs: [...(prod.specs || [])], specsAr: [...(prod.specs_ar || [])], tds: prod.tds_url || '', variants: vars.map((v) => ({ ...v })), removed: [] };
  const catOpts = cats.filter((c) => !c.parent_id).flatMap((p) => [p, ...cats.filter((c) => c.parent_id === p.id)])
    .map((c) => `<option value="${c.id}">${c.parent_id ? '↳ ' : ''}${esc(c.name)}</option>`).join('');

  root.innerHTML = `<div class="top"><div><a href="#/products">← Products</a><h1>${isNew ? 'Add product' : 'Edit product'}</h1></div>
      <div class="row auto">${isNew ? '' : '<button class="btn dng" id="del">Delete</button>'}<button class="btn pri" id="save">Save product</button></div></div>
    <div class="card"><h2>Basics</h2>
      <div class="grid2"><label class="f"><span>Name *</span><input id="name" value="${esc(prod.name)}"></label>
        <label class="f"><span>Category</span><select id="cat"><option value="">— Choose —</option>${catOpts}</select></label></div>
      <div class="grid3"><label class="f"><span>Brand</span><input id="brand" value="${esc(prod.brand || '')}"></label>
        <label class="f"><span>Status</span><select id="status">${STATUSES.map((s) => `<option value="${s}">${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></label>
        <label class="f"><span>Featured</span><select id="feat"><option value="false">No</option><option value="true">Yes, highlight on site</option></select></label></div>
      <label class="f"><span>Short line <small>(shown on product cards, e.g. "3m³, 5m³, 20m³ &amp; more")</small></span><input id="spec" value="${esc(prod.spec || '')}"></label>
      <div class="grid2"><label class="f"><span>Unit</span><input id="unit" value="${esc(prod.unit || 'Unit')}"></label>
        <label class="f"><span>Minimum order</span><input id="minorder" value="${esc(prod.min_order || '1 Unit')}"></label></div>
      <div class="f"><span style="font-weight:600;font-size:12px">Description</span><div id="rte"></div></div></div>
    <div class="card ar-card"><h2>Arabic version <span class="ar-title">النسخة العربية</span> <small class="muted">shown on the Arabic site (/ar). Empty fields are translated automatically when you save.</small></h2>
      <div class="row auto" style="margin-bottom:10px"><button type="button" class="btn" id="artr">Translate from English</button><button type="button" class="btn" id="artr-all">Re-translate everything</button><span class="muted" id="arnote">${prod.name_ar ? 'Please read the Arabic and correct anything that is not right. Your corrections are kept and never overwritten automatically.' : ''}</span></div>
      <div dir="rtl" class="ar-fields">
        <label class="f"><span>الاسم</span><input id="aname" value="${esc(prod.name_ar || '')}"></label>
        <label class="f"><span>السطر المختصر</span><input id="aspec" value="${esc(prod.spec_ar || '')}"></label>
        <div class="f"><span style="font-weight:600;font-size:12px">الوصف</span><div id="arte"></div></div>
        <div class="f"><span style="font-weight:600;font-size:12px">المواصفات</span><div id="arspecs"></div><button type="button" class="btn sm" id="aaddspec">+ إضافة صف</button></div>
        <label class="f"><span>عنوان الصفحة (SEO)</span><input id="aseot" value="${esc(prod.seo_title_ar || '')}" maxlength="70"></label>
        <label class="f"><span>وصف الصفحة (SEO)</span><input id="aseod" value="${esc(prod.seo_description_ar || '')}" maxlength="170"></label>
      </div></div>
    <div class="card"><h2>Photos <small class="muted">(first photo is the main one; images are resized and converted to WebP automatically)</small></h2><div class="photos" id="photos"></div></div>
    <div class="card"><h2>Specifications</h2><div id="specs"></div><button class="btn sm" id="addspec">+ Add row</button>
      <h3>Technical data sheet (PDF)</h3><div class="row auto"><span id="tdsname" class="muted"></span><input type="file" id="tds" accept="application/pdf" style="width:auto"><button class="btn sm dng" id="tdsrm">Remove</button></div></div>
    <div class="card"><h2>Variations</h2><p class="muted">Tick an option list (for example Size), then click the values this product comes in. If you tick two lists (for example Size and Colour), every combination appears below. <b>Press Save</b> to show them on the website.</p>
      <div id="vbuild"></div><div id="vtable"></div></div>
    <div class="card"><h2>SEO</h2><div class="grid2">
      <label class="f"><span>URL slug</span><input id="slug" value="${esc(prod.slug || '')}"></label><span></span>
      <label class="f"><span>Page title</span><input id="seot" value="${esc(prod.seo_title || '')}" maxlength="70"></label>
      <label class="f"><span>Meta description</span><input id="seod" value="${esc(prod.seo_description || '')}" maxlength="170"></label></div></div>`;

  $('#cat', root).value = prod.category_id || '';
  $('#status', root).value = prod.status; $('#feat', root).value = String(!!prod.is_featured);
  const rte = richText(prod.description || ''); $('#rte', root).appendChild(rte.el);
  const rteAr = richText(prod.description_ar || '', 'وصف المنتج...'); $('#arte', root).appendChild(rteAr.el);

  // Arabic specs rows + Gemini translation
  const drawSpecsAr = () => {
    $('#arspecs', root).innerHTML = state.specsAr.map((s, i) => `<div class="row" style="margin-bottom:6px"><input data-asl="${i}" placeholder="العنوان" value="${esc(s.label)}"><input data-asv="${i}" placeholder="القيمة" value="${esc(s.value)}"><button type="button" class="btn sm dng" data-asx="${i}" style="flex:none;min-width:0">✕</button></div>`).join('');
    $$('[data-asl]', root).forEach((i) => (i.oninput = () => (state.specsAr[+i.dataset.asl].label = i.value)));
    $$('[data-asv]', root).forEach((i) => (i.oninput = () => (state.specsAr[+i.dataset.asv].value = i.value)));
    $$('[data-asx]', root).forEach((b) => (b.onclick = () => { state.specsAr.splice(+b.dataset.asx, 1); drawSpecsAr(); }));
  };
  drawSpecsAr();
  $('#aaddspec', root).onclick = () => { state.specsAr.push({ label: '', value: '' }); drawSpecsAr(); };

  // Fills the Arabic fields from the English ones. Only empty fields unless `overwrite`.
  const arabicFromEnglish = async (overwrite) => {
    const cur = { name: $('#aname', root).value.trim(), spec: $('#aspec', root).value.trim(), desc: rteAr.value.replace(/<[^>]+>/g, '').trim(), seot: $('#aseot', root).value.trim(), seod: $('#aseod', root).value.trim() };
    const items = [];
    const add = (id, text, html) => { if (text && String(text).trim()) items.push({ id, text, html }); };
    if (overwrite || !cur.name) add('name', $('#name', root).value.trim());
    if (overwrite || !cur.spec) add('spec', $('#spec', root).value.trim());
    if (overwrite || !cur.desc) add('desc', rte.value, true);
    if (overwrite || !cur.seot) add('seot', $('#seot', root).value.trim());
    if (overwrite || !cur.seod) add('seod', $('#seod', root).value.trim());
    const specRows = state.specs.filter((s) => s.label.trim() && s.value.trim());
    const doSpecs = specRows.length && (overwrite || !state.specsAr.some((s) => s.label || s.value));
    if (doSpecs) specRows.forEach((s, i) => { add('sl' + i, s.label); add('sv' + i, s.value); });
    if (!items.length) return 0;
    const t = await translateToArabic(items);
    if (t.name) $('#aname', root).value = t.name;
    if (t.spec) $('#aspec', root).value = t.spec;
    if (t.desc) rteAr.setHtml(t.desc);
    if (t.seot) $('#aseot', root).value = t.seot;
    if (t.seod) $('#aseod', root).value = t.seod;
    if (doSpecs) { state.specsAr = specRows.map((s, i) => ({ label: t['sl' + i] || '', value: t['sv' + i] || '' })).filter((s) => s.label || s.value); drawSpecsAr(); }
    return Object.keys(t).length;
  };
  const runTranslate = async (overwrite) => {
    if (overwrite && !(await confirmBox('Replace the Arabic text with a fresh translation of the English? Anything you typed in Arabic will be overwritten.', 'Re-translate'))) return;
    const note = $('#arnote', root); note.textContent = 'Translating...';
    try { const n = await arabicFromEnglish(overwrite); note.textContent = n ? 'Done. Please read the Arabic before you save.' : 'Nothing to translate (the Arabic is already filled in).'; }
    catch (err) { note.textContent = ''; toast(err.message, true); }
  };
  $('#artr', root).onclick = () => runTranslate(false);
  $('#artr-all', root).onclick = () => runTranslate(true);
  if (isNew) $('#name', root).addEventListener('input', (e) => { if (!$('#slug', root).dataset.t) $('#slug', root).value = slugify(e.target.value); });
  $('#slug', root).addEventListener('input', () => { $('#slug', root).dataset.t = 1; });

  // photos
  const drawPhotos = () => {
    $('#photos', root).innerHTML = state.images.map((u, i) => `<div class="photo ${i === 0 ? 'main' : ''}">${i === 0 ? '<span class="main-badge">Main</span>' : ''}<img src="${esc(u)}" alt="">
      <div class="acts"><button data-l="${i}" title="Move left">◀</button><button data-m="${i}" title="Make main">★</button><button data-r="${i}" title="Move right">▶</button><button data-x="${i}" title="Remove">✕</button></div></div>`).join('')
      + `<label class="drop">+ Add photos<input type="file" id="pin" accept="image/jpeg,image/png,image/webp" multiple hidden></label>`;
    const mv = (a, b) => { if (b < 0 || b >= state.images.length) return; [state.images[a], state.images[b]] = [state.images[b], state.images[a]]; drawPhotos(); };
    $$('[data-l]', root).forEach((b) => (b.onclick = () => mv(+b.dataset.l, +b.dataset.l - 1)));
    $$('[data-r]', root).forEach((b) => (b.onclick = () => mv(+b.dataset.r, +b.dataset.r + 1)));
    $$('[data-m]', root).forEach((b) => (b.onclick = () => { const [u] = state.images.splice(+b.dataset.m, 1); state.images.unshift(u); drawPhotos(); }));
    $$('[data-x]', root).forEach((b) => (b.onclick = () => { state.images.splice(+b.dataset.x, 1); drawPhotos(); }));
    $('#pin', root).onchange = async (e) => {
      const files = [...e.target.files]; if (!files.length) return;
      for (const [n, f] of files.entries()) {
        try { state.images.push(await uploadImage(f, 'products', { aspect: 1, position: files.length > 1 ? `(${n + 1} of ${files.length})` : '' })); }
        catch (err) { if (!err.cancelled) toast(err.message, true); }
      }
      drawPhotos();
    };
  };
  drawPhotos();

  // specs + tds
  const drawSpecs = () => {
    $('#specs', root).innerHTML = state.specs.map((s, i) => `<div class="row" style="margin-bottom:6px"><input data-sl="${i}" placeholder="Label (e.g. Size)" value="${esc(s.label)}"><input data-sv="${i}" placeholder="Value" value="${esc(s.value)}"><button class="btn sm dng" data-sx="${i}" style="flex:none;min-width:0">✕</button></div>`).join('');
    $$('[data-sl]', root).forEach((i) => (i.oninput = () => (state.specs[+i.dataset.sl].label = i.value)));
    $$('[data-sv]', root).forEach((i) => (i.oninput = () => (state.specs[+i.dataset.sv].value = i.value)));
    $$('[data-sx]', root).forEach((b) => (b.onclick = () => { state.specs.splice(+b.dataset.sx, 1); drawSpecs(); }));
  };
  drawSpecs();
  $('#addspec', root).onclick = () => { state.specs.push({ label: '', value: '' }); drawSpecs(); };
  const drawTds = () => { $('#tdsname', root).innerHTML = state.tds ? `<a href="${esc(state.tds)}" target="_blank" rel="noopener">View current PDF</a>` : 'No file'; $('#tdsrm', root).style.display = state.tds ? '' : 'none'; };
  drawTds();
  $('#tds', root).onchange = async (e) => { try { state.tds = await uploadPdf(e.target.files[0]); drawTds(); toast('PDF uploaded'); } catch (err) { toast(err.message, true); } };
  $('#tdsrm', root).onclick = () => { state.tds = ''; drawTds(); };

  // variations
  const picked = {};   // typeName -> Set(values)
  const attrNames = new Set(state.variants.flatMap((v) => Object.keys(v.attributes || {})));
  types.filter((t) => attrNames.has(t.name)).forEach((t) => (picked[t.name] = new Set(state.variants.map((v) => v.attributes?.[t.name]).filter(Boolean))));
  // The rows are every combination of the ticked values (Size x Colour ...), rebuilt as you click.
  const dropped = {};   // saved rows taken out by un-ticking, so ticking again brings them back with their SKU/price/photo
  const syncVars = () => {
    const axes = Object.entries(picked).filter(([, set]) => set.size).map(([k, set]) => [k, [...set]]);
    let combos = axes.length ? [{}] : [];
    axes.forEach(([k, vals]) => { combos = combos.flatMap((c) => vals.map((v) => ({ ...c, [k]: v }))); });
    const listed = state.variants.filter((v) => Object.keys(v.attributes || {}).length);
    const byHand = state.variants.filter((v) => !Object.keys(v.attributes || {}).length);
    const rows = combos.map((attrs) => {
      const name = Object.values(attrs).join(' / ');
      const old = listed.find((v) => v.name === name) || dropped[name];
      if (old) { if (old.id) state.removed = state.removed.filter((x) => x !== old.id); return old; }
      // A new combination takes price, photo and stock from the row it grew out of (for example "4" -> "4 / Grey").
      const from = listed.find((v) => Object.entries(v.attributes).every(([k, val]) => attrs[k] === val));
      return { name, sku: '', attributes: attrs, image_url: from?.image_url || '', availability: from?.availability || 'in_stock', price: from?.price ?? '', is_active: from ? from.is_active !== false : true };
    });
    listed.filter((v) => v.id && !rows.includes(v)).forEach((v) => { dropped[v.name] = v; state.removed.push(v.id); });
    state.variants = [...rows, ...byHand];
    drawVars();
  };
  const drawBuild = () => {
    $('#vbuild', root).innerHTML = types.map((t) => `<div style="margin-bottom:8px"><label><input type="checkbox" data-t="${esc(t.name)}" ${picked[t.name] ? 'checked' : ''}> <b>${esc(t.name)}</b></label>
      ${picked[t.name] ? `<div class="chips" style="margin:4px 0 0 22px">${t.values.map((v) => `<span class="chip ${picked[t.name].has(v) ? 'on' : ''}" data-tv="${esc(t.name)}" data-v="${esc(v)}">${esc(v)}</span>`).join('')}</div>` : ''}</div>`).join('')
      + `<div class="row auto"><button type="button" class="btn" id="addv">+ Add single variation</button><a href="#/variations" class="muted">Manage sizes &amp; options</a></div>`;
    $$('[data-t]', root).forEach((c) => (c.onchange = () => { c.checked ? (picked[c.dataset.t] = new Set()) : delete picked[c.dataset.t]; drawBuild(); syncVars(); }));
    $$('[data-tv]', root).forEach((c) => (c.onclick = () => { const set = picked[c.dataset.tv]; set.has(c.dataset.v) ? set.delete(c.dataset.v) : set.add(c.dataset.v); drawBuild(); syncVars(); }));
    $('#addv', root).onclick = () => { state.variants.push({ name: '', sku: '', attributes: {}, image_url: '', availability: 'in_stock', price: '', is_active: true }); drawVars(); };
  };
  const drawVars = () => {
    $('#vtable', root).innerHTML = state.variants.length ? `<table style="margin-top:12px"><tr><th>Variation</th><th>SKU</th><th>Availability</th><th>Price (opt.)</th><th>Photo</th><th>On</th><th></th></tr>
      ${state.variants.map((v, i) => `<tr><td><input data-f="name" data-i="${i}" value="${esc(v.name)}"></td><td><input data-f="sku" data-i="${i}" value="${esc(v.sku || '')}"></td>
        <td><select data-f="availability" data-i="${i}">${['in_stock', 'on_request', 'out_of_stock'].map((a) => `<option value="${a}" ${v.availability === a ? 'selected' : ''}>${a.replace(/_/g, ' ')}</option>`).join('')}</select></td>
        <td><input type="number" step="0.01" min="0" data-f="price" data-i="${i}" value="${esc(v.price ?? '')}" style="width:90px"></td>
        <td>${v.image_url ? `<img class="thumb" src="${esc(v.image_url)}" alt="">` : ''}<input type="file" data-vi="${i}" accept="image/jpeg,image/png,image/webp" style="width:110px"></td>
        <td><input type="checkbox" data-f="is_active" data-i="${i}" ${v.is_active !== false ? 'checked' : ''}></td>
        <td><button class="btn sm dng" data-vx="${i}">✕</button></td></tr>`).join('')}</table>` : '';
    $$('[data-f]', root).forEach((el) => (el.oninput = el.onchange = () => { state.variants[+el.dataset.i][el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value; }));
    $$('[data-vx]', root).forEach((b) => (b.onclick = () => { const [v] = state.variants.splice(+b.dataset.vx, 1); if (v.id) state.removed.push(v.id); drawVars(); }));
    $$('[data-vi]', root).forEach((f) => (f.onchange = async () => { try { state.variants[+f.dataset.vi].image_url = await uploadImage(f.files[0], 'variants', { aspect: 1 }); drawVars(); } catch (err) { if (!err.cancelled) toast(err.message, true); } }));
  };
  drawBuild(); drawVars();

  // delete
  const del = $('#del', root);
  if (del) del.onclick = async () => {
    if (!(await confirmBox(`Delete "${prod.name}" and its variations? This cannot be undone.`))) return;
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) return toast(error.message, true);
    logActivity('delete', 'product', id, prod.name); location.hash = '#/products';
  };

  // save
  $('#save', root).onclick = async (ev) => {
    const name = $('#name', root).value.trim();
    if (!name) return toast('Name is required', true);
    if (state.variants.some((v) => !v.name.trim())) return toast('Every variation needs a name', true);
    ev.target.disabled = true;
    // Anything still empty in Arabic is translated now, so a new product is bilingual without extra clicks.
    let arNote = '';
    try { await arabicFromEnglish(false); } catch (err) { arNote = err.message; }
    const row = {
      name, slug: slugify($('#slug', root).value || name), category_id: $('#cat', root).value || null,
      brand: $('#brand', root).value.trim() || null, status: $('#status', root).value, is_featured: $('#feat', root).value === 'true',
      spec: $('#spec', root).value.trim() || null, unit: $('#unit', root).value.trim() || 'Unit', min_order: $('#minorder', root).value.trim() || '1 Unit',
      description: rte.value || null, images: state.images, specs: state.specs.filter((s) => s.label.trim() && s.value.trim()),
      tds_url: state.tds || null, seo_title: $('#seot', root).value.trim() || null, seo_description: $('#seod', root).value.trim() || null
    };
    // Not live until the Arabic exists: if it could not be produced, keep the product as a draft.
    const arText = (h) => String(h || '').replace(/<[^>]+>/g, '').trim();
    const arMissing = !$('#aname', root).value.trim() || (arText(rte.value) && !arText(rteAr.value));
    if (row.status === 'published' && arMissing) {
      row.status = 'draft'; $('#status', root).value = 'draft';
      arNote = (arNote ? arNote + ' ' : '') + 'Saved as a DRAFT because the Arabic version is not ready. Fill in the Arabic (or press "Translate from English") and publish again.';
    }
    const arRow = {
      name_ar: $('#aname', root).value.trim() || null, spec_ar: $('#aspec', root).value.trim() || null, description_ar: rteAr.value.replace(/<[^>]+>/g, '').trim() ? rteAr.value : null,
      specs_ar: state.specsAr.filter((s) => s.label.trim() && s.value.trim()), seo_title_ar: $('#aseot', root).value.trim() || null, seo_description_ar: $('#aseod', root).value.trim() || null
    };
    try {
      let pid = id;
      // If the Arabic columns are not in the database yet, still save the English and say so.
      const write = async (r) => (isNew ? supabase.from('products').insert(r).select('id').single() : supabase.from('products').update(r).eq('id', id));
      let res = await write({ ...row, ...arRow });
      if (res.error && /_ar\b|column/i.test(res.error.message)) { res = await write(row); arNote = arNote || 'Saved without Arabic: the database has not been updated for Arabic yet.'; }
      if (res.error) throw res.error;
      if (isNew) pid = res.data.id;
      if (state.removed.length) { const { error } = await supabase.from('product_variants').delete().in('id', state.removed); if (error) throw error; }
      for (const [i, v] of state.variants.entries()) {
        const vr = { product_id: pid, name: v.name.trim(), sku: (v.sku || '').trim() || null, attributes: v.attributes || {}, image_url: v.image_url || null,
          availability: v.availability, price: v.price === '' || v.price == null ? null : Number(v.price), sort_order: i, is_active: v.is_active !== false };
        // A row brought back after an earlier save had removed it no longer exists, so create it again.
        let done = v.id ? await supabase.from('product_variants').update(vr).eq('id', v.id).select('id').maybeSingle() : { data: null, error: null };
        if (!done.error && !done.data) done = await supabase.from('product_variants').insert(vr).select('id').single();
        if (done.error) throw done.error; v.id = done.data.id;
      }
      state.removed = [];
      logActivity(isNew ? 'create' : 'update', 'product', pid, name);
      toast(arNote ? `Product saved. ${arNote}` : 'Product saved', !!arNote && /database|DRAFT/.test(arNote));
      if (isNew) location.hash = `#/products/${pid}`; else ev.target.disabled = false;
    } catch (err) {
      ev.target.disabled = false;
      toast(/duplicate|unique/i.test(err.message) ? 'That URL slug or SKU is already used' : err.message, true);
    }
  };
}
