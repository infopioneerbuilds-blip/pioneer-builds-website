// Photo editor shown before an upload: crop (free or fixed ratio), rotate, flip, zoom,
// brightness and contrast. Built on Cropper.js (https://github.com/fengyuanchen/cropperjs), loaded only when needed.
import { esc, $, $$ } from './ui.js';

const RATIOS = [['Free', NaN], ['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9]];
const sameRatio = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) < 0.001;

// Resolves to a Blob with the edits applied (WebP), the original file for "Use as is",
// or null if the person skipped this photo.
export async function editImage(file, { aspect = NaN, position = '', maxSide = 1600 } = {}) {
  const [{ default: Cropper }] = await Promise.all([import('cropperjs'), import('cropperjs/dist/cropper.css')]);
  const url = URL.createObjectURL(file);

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `<div class="modal crop-modal" role="dialog" aria-modal="true" aria-label="Adjust photo">
      <h2>Adjust photo <span class="muted">${esc(position)} ${esc(file.name)}</span></h2>
      <div class="crop-stage" id="cs"><img id="ci" src="${url}" alt=""></div>
      <div class="crop-bar">
        <div class="chips" id="cr">${RATIOS.map(([l, v], i) => `<span class="chip ${sameRatio(v, aspect) ? 'on' : ''}" data-r="${i}">${l}</span>`).join('')}</div>
        <div class="crop-tools">
          <button type="button" class="btn sm" data-a="rl" title="Rotate left">⟲</button>
          <button type="button" class="btn sm" data-a="rr" title="Rotate right">⟳</button>
          <button type="button" class="btn sm" data-a="fh" title="Flip horizontally">⇆</button>
          <button type="button" class="btn sm" data-a="fv" title="Flip vertically">⇅</button>
          <button type="button" class="btn sm" data-a="zi" title="Zoom in">＋</button>
          <button type="button" class="btn sm" data-a="zo" title="Zoom out">－</button>
          <button type="button" class="btn sm" data-a="reset">Reset</button>
        </div>
      </div>
      <div class="crop-sliders">
        <label>Brightness <input type="range" id="cb" min="60" max="140" value="100"></label>
        <label>Contrast <input type="range" id="cc" min="60" max="140" value="100"></label>
      </div>
      <p class="muted" style="margin:6px 0 0">Drag the photo to move it, drag the box edges to crop, scroll to zoom. Square (1:1) fits the website's product cards best.</p>
      <div class="acts">
        <button type="button" class="btn" data-no>Skip this photo</button>
        <button type="button" class="btn" data-raw>Use as is</button>
        <button type="button" class="btn pri" data-ok>Apply &amp; upload</button>
      </div></div>`;
    document.body.appendChild(overlay);

    const img = $('#ci', overlay), stage = $('#cs', overlay);
    const cropper = new Cropper(img, { viewMode: 1, aspectRatio: aspect, autoCropArea: 0.92, background: false, responsive: true, checkOrientation: true, dragMode: 'move', toggleDragModeOnDblclick: false });
    let sx = 1, sy = 1;
    const setFilter = () => stage.style.setProperty('--crop-filter', `brightness(${$('#cb', overlay).value}%) contrast(${$('#cc', overlay).value}%)`);
    $('#cb', overlay).oninput = setFilter;
    $('#cc', overlay).oninput = setFilter;

    $$('#cr .chip', overlay).forEach((c) => (c.onclick = () => {
      $$('#cr .chip', overlay).forEach((x) => x.classList.toggle('on', x === c));
      cropper.setAspectRatio(RATIOS[+c.dataset.r][1]);
    }));
    $$('[data-a]', overlay).forEach((b) => (b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'rl') cropper.rotate(-90);
      else if (a === 'rr') cropper.rotate(90);
      else if (a === 'fh') { sx = -sx; cropper.scaleX(sx); }
      else if (a === 'fv') { sy = -sy; cropper.scaleY(sy); }
      else if (a === 'zi') cropper.zoom(0.1);
      else if (a === 'zo') cropper.zoom(-0.1);
      else if (a === 'reset') { cropper.reset(); sx = sy = 1; $('#cb', overlay).value = 100; $('#cc', overlay).value = 100; setFilter(); }
    }));

    const finish = (value) => {
      document.removeEventListener('keydown', onKey);
      cropper.destroy();
      URL.revokeObjectURL(url);
      overlay.remove();
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') finish(null); };
    document.addEventListener('keydown', onKey);

    $('[data-no]', overlay).onclick = () => finish(null);
    $('[data-raw]', overlay).onclick = () => finish(file);   // original file; the uploader still resizes and converts it
    $('[data-ok]', overlay).onclick = () => {
      const canvas = cropper.getCroppedCanvas({ maxWidth: maxSide, maxHeight: maxSide, imageSmoothingQuality: 'high' });
      if (!canvas) return finish(file);
      const b = +$('#cb', overlay).value / 100, c = +$('#cc', overlay).value / 100;
      if (b !== 1 || c !== 1) {   // brightness / contrast applied pixel by pixel so it works in every browser
        const ctx = canvas.getContext('2d');
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height), px = data.data;
        for (let i = 0; i < px.length; i += 4) {
          for (let k = 0; k < 3; k++) px[i + k] = Math.max(0, Math.min(255, (px[i + k] * b - 128) * c + 128));
        }
        ctx.putImageData(data, 0, 0);
      }
      canvas.toBlob((blob) => finish(blob || file), 'image/webp', 0.85);
    };
  });
}
