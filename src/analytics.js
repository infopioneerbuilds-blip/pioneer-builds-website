// Google Analytics 4 with a cookie-consent gate. Nothing is loaded or stored until the visitor accepts.
const GTM = import.meta.env.VITE_GTM_ID;            // e.g. GTM-XXXXXXX (Google Tag Manager)
const GA = import.meta.env.VITE_GA_MEASUREMENT_ID;  // e.g. G-XXXXXXXXXX (direct gtag.js, used only if no GTM id)
const KEY = 'pioneer_consent';
let loaded = false;

function loadGa() {
  if (loaded) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  if (GTM && /^GTM-[A-Z0-9]+$/.test(GTM)) {
    // "Google tag" container created by Google Analytics (Admin > Data streams > Configure tag).
    // Same bootstrap Google provides; it reads gtag() commands from the dataLayer.
    loaded = true;
    window.gtag('js', new Date());
    const s = document.createElement('script');
    s.async = true; s.src = `https://www.googletagmanager.com/gtm.js?id=${GTM}`;
    document.head.appendChild(s);
  } else if (GA && /^G-[A-Z0-9]+$/.test(GA)) {
    loaded = true;
    window.gtag('js', new Date());
    window.gtag('config', GA, { anonymize_ip: true, send_page_view: false });
    const s = document.createElement('script');
    s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${GA}`;
    document.head.appendChild(s);
  }
}

export function track(name, params = {}) {
  if (loaded && window.gtag) window.gtag('event', name, params);
}

// With the Google tag, GA's Enhanced Measurement already reports the first page view and
// browser-history (pushState) page changes, so only the direct gtag.js mode sends them itself.
export function pageView(path) {
  if (!GTM) track('page_view', { page_path: path, page_location: location.href, page_title: document.title });
}

function banner() {
  const el = document.createElement('div');
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Cookie consent');
  el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;max-width:560px;margin:0 auto;background:#111827;color:#f3f4f6;padding:14px 16px;border-radius:10px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px #0006;display:flex;gap:12px;align-items:center;flex-wrap:wrap';
  el.innerHTML = '<span style="flex:1;min-width:200px">We use cookies for anonymous visit statistics to improve this site.</span>';
  const mk = (label, bg, color, val) => {
    const b = document.createElement('button');
    b.textContent = label; b.style.cssText = `border:0;border-radius:6px;padding:8px 14px;cursor:pointer;font:inherit;font-weight:600;background:${bg};color:${color}`;
    b.onclick = () => { localStorage.setItem(KEY, val); el.remove(); if (val === 'granted') { loadGa(); pageView(location.pathname); } };
    return b;
  };
  el.append(mk('Decline', '#374151', '#fff', 'denied'), mk('Accept', '#b91c1c', '#fff', 'granted'));
  document.body.appendChild(el);
}

export function initAnalytics() {
  if (!GTM && !GA) return;
  const c = localStorage.getItem(KEY);
  if (c === 'granted') loadGa(); else if (!c) banner();
  // enquiry / contact clicks are tracked from link clicks anywhere on the page
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const h = a.getAttribute('href') || '';
    if (h.startsWith('tel:') || h.startsWith('mailto:')) track('contact_click', { method: h.startsWith('tel:') ? 'phone' : 'email' });
    else if (h.includes('wa.me/')) track('enquiry_whatsapp', { source: a.closest('.cart-page') ? 'cart' : 'general', items: (JSON.parse(localStorage.getItem('pioneer_cart') || '[]')).length });
  }, true);
}
