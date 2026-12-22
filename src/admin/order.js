import { supabase } from '../lib/supabase.js';
import { esc, $, $$, toast, logActivity, refreshSite } from './ui.js';

// Choose the order products appear in on each category page. The storefront sorts by sort_order.
export async function orderView(root) {
  const { data: cats = [] } = await supabase.from('categories').select('id,name,parent_id').order('sort_order').order('name');
  const tops = cats.filter((c) => !c.parent_id);
  let list = [], slots = [], dirty = false;

  root.innerHTML = `<div class="top"><h1>Product order</h1><button class="btn pri" id="save" disabled>Save order</button></div>
    <p class="muted">Pick a category, then drag products up or down (or use the buttons). Number 1 is shown first on that category's page.</p>
    <div class="card"><select id="cat"><option value="">Choose a category...</option>${tops.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
    <div class="card" id="box"><p class="muted">No category chosen.</p></div>`;

  const setDirty = (v) => { dirty = v; $('#save', root).disabled = !v; };

  const draw = () => {
    $('#box', root).innerHTML = list.length ? `<ul class="ord">${list.map((p, i) => `<li draggable="true" data-i="${i}">
      <b class="pos">${i + 1}</b>${p.images?.[0] ? `<img class="thumb" loading="lazy" src="${esc(p.images[0])}" alt="">` : '<span class="thumb"></span>'}
      <span class="name">${esc(p.name)}${p.status === 'published' ? '' : ` <span class="tag ${p.status}">${p.status}</span>`}</span>
      <button class="btn sm" data-top title="Show first">To top</button><button class="btn sm" data-up title="Move up">↑</button><button class="btn sm" data-down title="Move down">↓</button></li>`).join('')}</ul>`
      : '<p class="muted">No products in this category.</p>';
    let from = null;
    $$('.ord li', root).forEach((li) => {
      const i = +li.dataset.i;
      const move = (to) => { if (to < 0 || to >= list.length || to === i) return; list.splice(to, 0, ...list.splice(i, 1)); setDirty(true); draw(); };
      $('[data-top]', li).onclick = () => move(0);
      $('[data-up]', li).onclick = () => move(i - 1);
      $('[data-down]', li).onclick = () => move(i + 1);
      li.ondragstart = (e) => { from = i; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); };
      li.ondragend = () => li.classList.remove('drag');
      li.ondragover = (e) => e.preventDefault();
      li.ondrop = (e) => { e.preventDefault(); if (from === null || from === i) return; list.splice(i, 0, ...list.splice(from, 1)); setDirty(true); draw(); };
    });
  };

  const load = async (id) => {
    setDirty(false);
    if (!id) { list = []; $('#box', root).innerHTML = '<p class="muted">No category chosen.</p>'; return; }
    $('#box', root).textContent = 'Loading...';
    const ids = [id, ...cats.filter((c) => c.parent_id === id).map((c) => c.id)];
    const { data, error } = await supabase.from('products').select('id,name,images,status,sort_order').in('category_id', ids).order('sort_order').order('name').limit(2000);
    if (error) return ($('#box', root).textContent = error.message);
    list = data;
    slots = data.map((p) => p.sort_order || 0);   // already ascending
    for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
    draw();
  };

  let current = '';
  $('#cat', root).onchange = (e) => {
    if (dirty && !window.confirm('You have not saved the new order. Leave it?')) { e.target.value = current; return; }
    current = e.target.value; load(current);
  };

  // The category keeps the same set of position numbers; only who holds which one changes.
  $('#save', root).onclick = async () => {
    $('#save', root).disabled = true;
    const changed = list.map((p, i) => ({ p, n: slots[i] })).filter(({ p, n }) => p.sort_order !== n);
    for (let i = 0; i < changed.length; i += 20) {
      const res = await Promise.all(changed.slice(i, i + 20).map(({ p, n }) => supabase.from('products').update({ sort_order: n }).eq('id', p.id)));
      const bad = res.find((r) => r.error);
      if (bad) { setDirty(true); return toast(bad.error.message, true); }
    }
    changed.forEach(({ p, n }) => (p.sort_order = n));
    logActivity('update', 'category', current, `product order: ${tops.find((c) => c.id === current)?.name || ''}`);
    setDirty(false); toast('Order saved'); refreshSite();
  };
}
