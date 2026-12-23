import { supabase } from '../lib/supabase.js';
import { esc, $, $$, modal, confirmBox, toast, logActivity } from './ui.js';

// Attribute library: Size, Grade, Colour, Pack size ... reused by every product's variations.
export async function variationsView(root) {
  root.innerHTML = `<div class="top"><h1>Variation attributes</h1><button class="btn pri" id="add">+ New attribute</button></div>
    <p class="muted">These are only lists to pick from. To show choices on the website, open a product, go to <b>Variations</b>, click the values it comes in and press Save.</p>
    <div class="card" id="list">Loading...</div>`;
  $('#add', root).onclick = () => edit();
  await load();

  async function load() {
    const { data, error } = await supabase.from('variation_types').select('*').order('name');
    if (error) return ($('#list', root).textContent = error.message);
    $('#list', root).innerHTML = data.length ? `<table><tr><th>Attribute</th><th>Values</th><th></th></tr>${data.map((t) => `
      <tr data-id="${t.id}"><td><b>${esc(t.name)}</b></td>
      <td>${(t.values || []).map((v) => `<span class="tag">${esc(v)}</span>`).join(' ') || '<span class="muted">none</span>'}</td>
      <td class="right nowrap"><button class="btn sm" data-edit>Edit</button> <button class="btn sm dng" data-del>Delete</button></td></tr>`).join('')}</table>` : '<p class="muted">No attributes yet.</p>';
    $$('tr[data-id]', root).forEach((tr) => {
      const t = data.find((x) => x.id === tr.dataset.id);
      $('[data-edit]', tr).onclick = () => edit(t);
      $('[data-del]', tr).onclick = async () => {
        if (!(await confirmBox(`Delete attribute "${t.name}"? Existing variations keep their saved values.`))) return;
        const { error } = await supabase.from('variation_types').delete().eq('id', t.id);
        if (error) return toast(error.message, true);
        logActivity('delete', 'variation_type', t.id, t.name); load();
      };
    });
  }

  function edit(t) {
    const m = modal(`<h2>${t ? 'Edit' : 'New'} attribute</h2><form id="f">
      <label class="f"><span>Name</span><input name="name" required value="${esc(t?.name || '')}" placeholder="e.g. Thickness"></label>
      <label class="f"><span>Values <small>(one per line)</small></span><textarea name="values" rows="8">${esc((t?.values || []).join('\n'))}</textarea></label>
      <div class="acts"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>`);
    $('[data-x]', m.el).onclick = m.close;
    $('#f', m.el).onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      // "Size", "SIZE" and " size " are the same option: one list per name, and no repeated values.
      const key = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();
      const values = [...new Map(f.values.value.split('\n').map((v) => v.trim()).filter(Boolean).map((v) => [key(v), v])).values()];
      const row = { name: f.name.value.trim().replace(/\s+/g, ' '), values };
      const { data: all, error: readError } = await supabase.from('variation_types').select('id,name');
      if (readError) return toast(readError.message, true);
      const same = all.find((x) => x.id !== t?.id && key(x.name) === key(row.name));
      if (same) return toast(`"${same.name}" already exists. Open it with Edit and add your values there.`, true);
      const { error } = t ? await supabase.from('variation_types').update(row).eq('id', t.id) : await supabase.from('variation_types').insert(row);
      if (error) return toast(error.message.includes('duplicate') ? `"${row.name}" already exists. Open it with Edit and add your values there.` : error.message, true);
      logActivity(t ? 'update' : 'create', 'variation_type', t?.id, row.name);
      m.close(); toast('Saved'); load();
    };
  }
}
