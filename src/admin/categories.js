import { supabase } from '../lib/supabase.js';
import { esc, $, $$, modal, confirmBox, toast, slugify, uploadImage, logActivity, translateToArabic } from './ui.js';

export async function categoriesView(root) {
  root.innerHTML = `<div class="top"><h1>Categories</h1><button class="btn pri" id="add">+ New category</button></div><div class="card" id="tree">Loading...</div>`;
  $('#add', root).onclick = () => edit(null, null, load);
  await load();

  async function load() {
    const [{ data: cats, error }, { data: prods }] = await Promise.all([
      supabase.from('categories').select('*').order('sort_order').order('name'),
      supabase.from('products').select('category_id')
    ]);
    if (error) return ($('#tree', root).textContent = error.message);
    const counts = {};
    (prods || []).forEach((p) => { counts[p.category_id] = (counts[p.category_id] || 0) + 1; });
    const kids = (pid) => cats.filter((c) => c.parent_id === pid);
    const rows = [];
    const walk = (pid, depth) => kids(pid).forEach((c, i, arr) => {
      rows.push({ c, depth, i, n: arr.length, sibs: arr });
      walk(c.id, depth + 1);
    });
    walk(null, 0);
    $('#tree', root).innerHTML = rows.length ? rows.map(({ c, depth, i, n }) => `
      <div class="tree-row ${depth ? 'sub' : ''}" style="padding-left:${6 + depth * 28}px" data-id="${c.id}">
        ${c.cover_image ? `<img class="thumb" src="${esc(c.cover_image)}" alt="">` : '<span class="thumb"></span>'}
        <span class="name">${depth ? '↳ ' : ''}${esc(c.name)} <span class="muted">/${esc(c.slug)}</span></span>
        <span class="muted">${counts[c.id] || 0} products</span>
        <span class="tag ${c.is_active ? 'published' : 'hidden'}">${c.is_active ? 'Visible' : 'Hidden'}</span>
        <button class="btn sm" data-up ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn sm" data-down ${i === n - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn sm" data-sub>+ Sub</button>
        <button class="btn sm" data-edit>Edit</button>
        <button class="btn sm dng" data-del>Delete</button>
      </div>`).join('') : '<p class="muted">No categories yet.</p>';

    $$('.tree-row', root).forEach((row, idx) => {
      const { c, sibs } = rows[idx];
      $('[data-edit]', row).onclick = () => edit(c, null, load, cats);
      $('[data-sub]', row).onclick = () => edit(null, c.id, load, cats);
      $('[data-up]', row).onclick = () => swap(c, sibs[sibs.indexOf(c) - 1], sibs);
      $('[data-down]', row).onclick = () => swap(c, sibs[sibs.indexOf(c) + 1], sibs);
      $('[data-del]', row).onclick = () => remove(c, counts[c.id] || 0, kids(c.id).length);
    });
  }

  async function swap(a, b, sibs) {
    if (!b) return;
    // renumber the whole sibling group so equal sort_orders cannot break ordering
    const order = sibs.map((s) => s.id);
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    [order[ia], order[ib]] = [order[ib], order[ia]];
    await Promise.all(order.map((id, i) => supabase.from('categories').update({ sort_order: i }).eq('id', id)));
    load();
  }

  async function remove(c, nProducts, nKids) {
    if (nProducts) return toast(`"${c.name}" still has ${nProducts} product(s). Move or delete them first.`, true);
    if (nKids) return toast(`"${c.name}" has sub-categories. Delete or move them first.`, true);
    if (!(await confirmBox(`Delete category "${c.name}"? This cannot be undone.`))) return;
    const { error } = await supabase.from('categories').delete().eq('id', c.id);
    if (error) return toast(error.message, true);
    logActivity('delete', 'category', c.id, c.name);
    toast('Category deleted'); load();
  }
}

function edit(cat, parentId, done, allCats) {
  const c = cat || { name: '', slug: '', tagline: '', description: '', cover_image: '', accent: '#b91c1c', is_active: true, parent_id: parentId };
  const m = modal(`<h2>${cat ? 'Edit' : 'New'} ${c.parent_id ? 'sub-category' : 'category'}</h2>
    <form id="f">
      <label class="f"><span>Name</span><input name="name" required value="${esc(c.name)}"></label>
      <div class="grid2">
        <label class="f"><span>URL slug <small>(auto from name)</small></span><input name="slug" value="${esc(c.slug)}"></label>
        <label class="f"><span>Parent</span><select name="parent_id"></select></label>
      </div>
      <label class="f"><span>Tagline</span><input name="tagline" value="${esc(c.tagline)}"></label>
      <label class="f"><span>Description</span><textarea name="description" rows="3">${esc(c.description)}</textarea></label>
      <div class="grid2">
        <label class="f"><span>Accent colour</span><input type="color" name="accent" value="${esc(c.accent || '#b91c1c')}"></label>
        <label class="f"><span>Visibility</span><select name="is_active"><option value="true">Visible on site</option><option value="false">Hidden</option></select></label>
      </div>
      <div class="f"><span style="font-weight:600;font-size:12px">Cover image</span><br>
        <img id="cv" class="thumb" style="width:120px;height:80px;margin:6px 0;${c.cover_image ? '' : 'display:none'}" src="${esc(c.cover_image || '')}" alt="">
        <input type="file" id="file" accept="image/jpeg,image/png,image/webp"></div>
      <h3 style="margin:14px 0 6px">Arabic <span class="ar-title">العربية</span> <small class="muted">(empty fields are translated automatically on save)</small></h3>
      <div dir="rtl">
        <label class="f"><span>الاسم</span><input name="name_ar" value="${esc(c.name_ar || '')}"></label>
        <label class="f"><span>الشعار</span><input name="tagline_ar" value="${esc(c.tagline_ar || '')}"></label>
        <label class="f"><span>الوصف</span><textarea name="description_ar" rows="3">${esc(c.description_ar || '')}</textarea></label>
        <div class="grid2"><label class="f"><span>عنوان SEO</span><input name="seo_title_ar" value="${esc(c.seo_title_ar || '')}"></label>
        <label class="f"><span>وصف SEO</span><input name="seo_description_ar" value="${esc(c.seo_description_ar || '')}"></label></div>
      </div>
      <div class="grid2">
        <label class="f"><span>SEO title</span><input name="seo_title" value="${esc(c.seo_title || '')}"></label>
        <label class="f"><span>SEO description</span><input name="seo_description" value="${esc(c.seo_description || '')}"></label>
      </div>
      <div class="acts"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri" id="save">Save</button></div>
    </form>`);
  const f = $('#f', m.el);
  f.is_active.value = String(c.is_active !== false);
  let cover = c.cover_image || '';

  // parent picker: top-level choices only (two levels), never itself
  (async () => {
    const cats = allCats || (await supabase.from('categories').select('id,name,parent_id').order('name')).data || [];
    f.parent_id.innerHTML = `<option value="">(Top level)</option>` +
      cats.filter((x) => !x.parent_id && x.id !== c.id).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    f.parent_id.value = c.parent_id || '';
  })();

  if (!cat) f.name.addEventListener('input', () => { if (!f.slug.dataset.touched) f.slug.value = slugify(f.name.value); });
  f.slug.addEventListener('input', () => { f.slug.dataset.touched = 1; });
  $('[data-x]', m.el).onclick = m.close;
  $('#file', m.el).onchange = async (e) => {
    try { cover = await uploadImage(e.target.files[0], 'categories'); $('#cv', m.el).src = cover; $('#cv', m.el).style.display = ''; }
    catch (err) { if (!err.cancelled) toast(err.message, true); }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const row = {
      name: f.name.value.trim(), slug: slugify(f.slug.value || f.name.value), parent_id: f.parent_id.value || null,
      tagline: f.tagline.value.trim() || null, description: f.description.value.trim() || null,
      accent: f.accent.value, is_active: f.is_active.value === 'true', cover_image: cover || null,
      seo_title: f.seo_title.value.trim() || null, seo_description: f.seo_description.value.trim() || null
    };
    $('#save', m.el).disabled = true;
    // Fill empty Arabic fields with Gemini so the Arabic site always has the new text.
    const ar = { name_ar: f.name_ar.value.trim(), tagline_ar: f.tagline_ar.value.trim(), description_ar: f.description_ar.value.trim(), seo_title_ar: f.seo_title_ar.value.trim(), seo_description_ar: f.seo_description_ar.value.trim() };
    let arNote = '';
    try {
      const want = [['name_ar', row.name], ['tagline_ar', row.tagline], ['description_ar', row.description], ['seo_title_ar', row.seo_title], ['seo_description_ar', row.seo_description]]
        .filter(([k, src]) => !ar[k] && src).map(([k, src]) => ({ id: k, text: src }));
      if (want.length) Object.assign(ar, await translateToArabic(want));
    } catch (err) { arNote = err.message; }
    const arRow = Object.fromEntries(Object.entries(ar).map(([k, v]) => [k, v || null]));
    let { error } = await (cat ? supabase.from('categories').update({ ...row, ...arRow }).eq('id', cat.id) : supabase.from('categories').insert({ ...row, ...arRow }));
    if (error && /_ar\b|column/i.test(error.message)) {   // database not updated for Arabic yet: keep the English save working
      ({ error } = await (cat ? supabase.from('categories').update(row).eq('id', cat.id) : supabase.from('categories').insert(row)));
      arNote = arNote || 'Saved without Arabic: the database has not been updated for Arabic yet.';
    }
    if (error) { $('#save', m.el).disabled = false; return toast(error.message.includes('duplicate') ? 'That URL slug is already used' : error.message, true); }
    logActivity(cat ? 'update' : 'create', 'category', cat?.id, row.name);
    toast(arNote ? `Saved. ${arNote}` : 'Saved', !!arNote && /database/.test(arNote)); m.close(); done();
  };
}
