import './admin.css';
import { supabase, supabaseConfigured } from '../lib/supabase.js';
import { esc, $, toast } from './ui.js';
import { dashboardView } from './dashboard.js';
import { categoriesView } from './categories.js';
import { productsView, productForm } from './products.js';
import { variationsView } from './variations.js';
import { analyticsView } from './analytics.js';
import { orderView } from './order.js';

const app = $('#app');
let profile = null;

if (!supabaseConfigured) {
  app.innerHTML = `<div class="login"><div class="card"><h1>Setup needed</h1><p>Supabase is not configured. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code> and restart. See SETUP-ADMIN.md.</p></div></div>`;
} else boot();

async function boot() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return loginScreen();
  const { data } = await supabase.from('profiles').select('role,full_name').eq('id', session.user.id).single();
  profile = { ...(data || { role: 'none' }), email: session.user.email };
  if (!['admin', 'editor'].includes(profile.role)) return noAccess();
  shell();
  window.addEventListener('hashchange', route);
  route();
}

function loginScreen(msg = '') {
  app.innerHTML = `<div class="login"><div class="card"><h1>Pioneer Admin</h1><p class="muted">Sign in to manage the catalogue.</p>
    <form id="f"><label class="f"><span>Email</span><input type="email" name="email" required autocomplete="username"></label>
    <label class="f"><span>Password</span><input type="password" name="password" required autocomplete="current-password"></label>
    <div class="err" id="err">${esc(msg)}</div><button class="btn pri" style="width:100%">Sign in</button></form></div></div>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; $('#err').textContent = '';
    const { error } = await supabase.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    if (error) return ($('#err').textContent = 'Wrong email or password.');
    boot();
  };
}

function noAccess() {
  app.innerHTML = `<div class="login"><div class="card"><h1>No access</h1><p>This account has not been given admin access yet. Ask the site owner to enable it.</p><button class="btn" id="out">Sign out</button></div></div>`;
  $('#out').onclick = async () => { await supabase.auth.signOut(); loginScreen(); };
}

function shell() {
  const links = [['dashboard', 'Home'], ['products', 'Products'], ['categories', 'Categories'], ['order', 'Product order'], ['variations', 'Sizes & options'], ...(profile.role === 'admin' ? [['analytics', 'Analytics']] : [])];
  app.innerHTML = `<div class="shell"><aside class="side"><div class="brand">Pioneer BMT<small>Admin</small></div>
    ${links.map(([k, l]) => `<a href="#/${k}" data-k="${k}">${l}</a>`).join('')}
    <a href="/" target="_blank" rel="noopener" style="margin-top:8px">View website ↗</a>
    <div class="me">${esc(profile.email)}<br>${esc(profile.role)}<button class="btn sm" id="out">Sign out</button></div></aside><main class="main" id="view"></main></div>`;
  $('#out').onclick = async () => { await supabase.auth.signOut(); location.hash = ''; location.reload(); };
}

async function route() {
  const [, key = 'dashboard', sub] = location.hash.split('/');
  document.querySelectorAll('.side a[data-k]').forEach((a) => a.classList.toggle('on', a.dataset.k === key));
  const view = $('#view');
  window.scrollTo(0, 0);
  try {
    if (key === 'products' && sub) await productForm(view, sub);
    else if (key === 'products') await productsView(view);
    else if (key === 'categories') await categoriesView(view);
    else if (key === 'variations') await variationsView(view);
    else if (key === 'order') await orderView(view);
    else if (key === 'analytics') await analyticsView(view, profile);
    else await dashboardView(view, profile);
  } catch (e) { console.error(e); view.innerHTML = `<p class="err">${esc(e.message)}</p>`; toast(e.message, true); }
}

supabase?.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') loginScreen(); });
