// Allow-list HTML sanitiser for admin-written descriptions (used when saving and when showing them on the public site).
const ALLOWED = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H3', 'H4', 'A']);
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const walk = (node) => {
    [...node.childNodes].forEach((ch) => {
      if (ch.nodeType === 3) return;
      if (ch.nodeType !== 1) return ch.remove();
      if (!ALLOWED.has(ch.tagName)) {
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT'].includes(ch.tagName)) return ch.remove();
        walk(ch);
        ch.replaceWith(...ch.childNodes);
        return;
      }
      [...ch.attributes].forEach((a) => {
        const ok = ch.tagName === 'A' && a.name === 'href' && /^(https?:|mailto:|tel:|\/)/i.test(a.value);
        if (!ok) ch.removeAttribute(a.name);
      });
      if (ch.tagName === 'A') { ch.setAttribute('rel', 'noopener noreferrer'); ch.setAttribute('target', '_blank'); }
      walk(ch);
    });
  };
  walk(doc.body.firstElementChild);
  return doc.body.firstElementChild.innerHTML.trim();
}
