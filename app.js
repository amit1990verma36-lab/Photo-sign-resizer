(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const fmtSize = b => b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(2) + ' MB';
const MIME = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };
const toBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- presets ---------- */
// Common defaults only. Users must always follow the official notification.
const BUILT_IN = [
  { group: 'Photos', name: 'Photo · 200 × 230 px · up to 50 KB', w: 200, h: 230, min: 0, max: 50 },
  { group: 'Photos', name: 'Photo · 3.5 × 4.5 cm (413 × 531 px) · up to 100 KB', w: 413, h: 531, min: 0, max: 100 },
  { group: 'Photos', name: 'Passport photo · 2 × 2 in (600 × 600 px) · up to 240 KB', w: 600, h: 600, min: 0, max: 240 },
  { group: 'Photos', name: 'Square photo · 300 × 300 px · up to 100 KB', w: 300, h: 300, min: 0, max: 100 },
  { group: 'Photos', name: 'Profile picture · 400 × 400 px · up to 200 KB', w: 400, h: 400, min: 0, max: 200 },
  { group: 'Signatures', name: 'Signature · 140 × 60 px · up to 20 KB', w: 140, h: 60, min: 0, max: 20 },
  { group: 'Signatures', name: 'Signature · 300 × 100 px · up to 50 KB', w: 300, h: 100, min: 0, max: 50 },
  { group: 'Signatures', name: 'Signature · 4 × 2 cm (472 × 236 px) · up to 50 KB', w: 472, h: 236, min: 0, max: 50 }
];
const TAB_PRESETS = {
  photo: { w: 200, h: 230, min: 0, max: 50 },
  signature: { w: 140, h: 60, min: 0, max: 20 }
};
const DEFAULTS = { w: 200, h: 230, min: 0, max: 50, fit: 'crop', fmt: 'jpg', focus: 'center', bg: '#ffffff', tab: 'photo' };
const FIT_HINTS = {
  crop: 'Fills the exact size by trimming the edges. Best for photos.',
  stretch: 'Forces the exact size and may distort the picture.',
  keep: 'Keeps the original shape and fits inside the size you entered.',
  pad: 'Keeps the original shape and adds background colour to reach the exact size.'
};

/* ---------- state ---------- */
const el = { w: $('#w'), h: $('#h'), min: $('#minKB'), max: $('#maxKB'), focus: $('#focus'), bg: $('#bg'), preset: $('#preset') };
const items = [];
let uid = 0, runId = 0, timer = 0, tab = 'photo';

/* ---------- settings ---------- */
function getOptions() {
  return {
    w: Math.round(+el.w.value), h: Math.round(+el.h.value),
    min: Math.max(0, +el.min.value || 0), max: Math.max(0, +el.max.value || 0),
    fit: $('input[name=fit]:checked').value, fmt: $('input[name=fmt]:checked').value,
    focus: el.focus.value, bg: el.bg.value
  };
}
function setRadio(name, val) { const r = $(`input[name=${name}][value=${val}]`); if (r) r.checked = true; }
function applyValues(p) {
  if (p.w != null) el.w.value = p.w;
  if (p.h != null) el.h.value = p.h;
  if (p.min != null) el.min.value = p.min || '';
  if (p.max != null) el.max.value = p.max || '';
  if (p.fit) setRadio('fit', p.fit);
  if (p.fmt) setRadio('fmt', p.fmt);
  if (p.focus) el.focus.value = p.focus;
  if (p.bg) el.bg.value = p.bg;
}
function setTab(n) {
  tab = n;
  $$('.tab').forEach(t => { const on = t.dataset.tab === n; t.classList.toggle('active', on); t.setAttribute('aria-selected', on); });
}
function checkOptions(o) {
  let e = '';
  if (!(o.w >= 1 && o.h >= 1)) e = 'Enter a valid width and height in pixels.';
  else if (o.w > 8000 || o.h > 8000) e = 'Maximum supported size is 8000 px.';
  else if (o.min && o.max && o.min > o.max) e = 'Minimum KB cannot be greater than maximum KB.';
  const m = $('#formMsg'); m.textContent = e; m.hidden = !e;
  return !e;
}
function onSettings() {
  const o = getOptions();
  $('#fitHint').textContent = FIT_HINTS[o.fit];
  $('#focusField').hidden = o.fit !== 'crop';
  store.set('psr_settings', { ...o, tab });
  schedule();
}

/* ---------- presets UI ---------- */
const userPresets = () => store.get('psr_user_presets', []);
function buildPresets(selected = '') {
  let html = '<option value="">Choose a popular size…</option>';
  [...new Set(BUILT_IN.map(p => p.group))].forEach(g => {
    html += `<optgroup label="${g}">` + BUILT_IN.map((p, i) => p.group === g ? `<option value="b${i}">${esc(p.name)}</option>` : '').join('') + '</optgroup>';
  });
  const up = userPresets();
  if (up.length) html += '<optgroup label="My presets">' + up.map((p, i) => `<option value="u${i}">${esc(p.name)}</option>`).join('') + '</optgroup>';
  el.preset.innerHTML = html;
  el.preset.value = selected;
}
el.preset.addEventListener('change', () => {
  const v = el.preset.value;
  $('#delPreset').hidden = !v.startsWith('u');
  if (!v) return;
  const p = v[0] === 'b' ? BUILT_IN[+v.slice(1)] : userPresets()[+v.slice(1)];
  if (!p) return;
  applyValues(p); setTab('custom'); onSettings();
});
$('#savePreset').addEventListener('click', () => {
  const o = getOptions(); if (!checkOptions(o)) return;
  const name = (prompt('Name this preset (e.g. "Bank form photo")', `${o.w}×${o.h}px · ${o.max ? o.max + ' KB' : 'no limit'}`) || '').trim();
  if (!name) return;
  const list = userPresets();
  list.push({ name, w: o.w, h: o.h, min: o.min, max: o.max, fit: o.fit, fmt: o.fmt });
  store.set('psr_user_presets', list);
  buildPresets('u' + (list.length - 1)); $('#delPreset').hidden = false; toast('Preset saved ✓');
});
$('#delPreset').addEventListener('click', () => {
  const v = el.preset.value; if (!v.startsWith('u')) return;
  const list = userPresets(); list.splice(+v.slice(1), 1);
  store.set('psr_user_presets', list); buildPresets(); $('#delPreset').hidden = true; toast('Preset deleted');
});
$$('.tab').forEach(t => t.addEventListener('click', () => {
  const n = t.dataset.tab; setTab(n);
  if (TAB_PRESETS[n]) { applyValues(TAB_PRESETS[n]); el.preset.value = ''; $('#delPreset').hidden = true; }
  onSettings();
}));
$('.settings').addEventListener('input', e => {
  const t = e.target;
  if (t === el.preset || t.type === 'file') return;
  if ([el.w, el.h, el.min, el.max].includes(t)) { setTab('custom'); el.preset.value = ''; $('#delPreset').hidden = true; }
  onSettings();
});

/* ---------- adding files ---------- */
function loadImage(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }); }
function addFiles(list) {
  const files = [...list].filter(f => f.type.startsWith('image/'));
  if (!files.length) { toast('Please choose image files (JPG, PNG, WebP).'); return; }
  files.forEach(f => {
    const it = { id: ++uid, file: f, name: f.name || 'pasted-image', rot: 0, status: 'loading', result: null, origUrl: URL.createObjectURL(f) };
    items.push(it);
    loadImage(it.origUrl)
      .then(img => { it.img = img; it.status = 'queued'; schedule(0); })
      .catch(() => { it.status = 'error'; it.error = 'This image could not be read by your browser.'; renderList(); });
  });
  renderList();
}
const drop = $('#drop'), fileInput = $('#file');
fileInput.addEventListener('change', () => { addFiles([...fileInput.files]); fileInput.value = ''; });
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('dragover'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('dragover'); }));
drop.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
['dragover', 'drop'].forEach(ev => window.addEventListener(ev, e => e.preventDefault()));
window.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) addFiles(f); });

/* ---------- processing ---------- */
function schedule(delay = 350) { clearTimeout(timer); timer = setTimeout(processAll, delay); }
async function processAll() {
  const o = getOptions(); if (!checkOptions(o)) return;
  const my = ++runId;
  for (const it of items.slice()) {
    if (my !== runId) return;
    if (!it.img) continue;
    await processItem(it, o);
  }
}
function getSource(it) {
  const img = it.img, iw = img.naturalWidth, ih = img.naturalHeight, rot = it.rot % 360;
  if (!rot) return { src: img, sw: iw, sh: ih };
  if (!it.rc || it.rc.rot !== rot) {
    const k = Math.min(1, 4096 / Math.max(iw, ih));
    const w = Math.round(iw * k), h = Math.round(ih * k), swap = rot === 90 || rot === 270;
    const c = document.createElement('canvas'); c.width = swap ? h : w; c.height = swap ? w : h;
    const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180);
    x.drawImage(img, -w / 2, -h / 2, w, h);
    it.rc = { rot, c };
  }
  const c = it.rc.c; return { src: c, sw: c.width, sh: c.height };
}
function draw(it, o) {
  const { src, sw, sh } = getSource(it);
  let W = o.w, H = o.h, sx = 0, sy = 0, sW = sw, sH = sh, dx = 0, dy = 0, dw, dh;
  if (o.fit === 'crop') {
    const tr = W / H, sr = sw / sh;
    if (sr > tr) { sW = sh * tr; sx = (sw - sW) / 2; }
    else { sH = sw / tr; sy = o.focus === 'top' ? 0 : o.focus === 'bottom' ? sh - sH : (sh - sH) / 2; }
    dw = W; dh = H;
  } else if (o.fit === 'keep' || o.fit === 'pad') {
    const s = Math.min(W / sw, H / sh);
    dw = Math.max(1, Math.round(sw * s)); dh = Math.max(1, Math.round(sh * s));
    if (o.fit === 'keep') { W = dw; H = dh; } else { dx = Math.round((W - dw) / 2); dy = Math.round((H - dh) / 2); }
  } else { dw = W; dh = H; }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (o.fmt === 'jpg' || o.fit === 'pad') { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, W, H); }
  ctx.drawImage(src, sx, sy, sW, sH, dx, dy, dw, dh);
  return c;
}
async function encode(canvas, o) {
  // Max uses 1 KB = 1000 bytes (safe for any portal), min uses 1024 bytes.
  const type = MIME[o.fmt], maxB = o.max * 1000, minB = o.min * 1024;
  let blob, ok = true, note = '';
  if (o.fmt === 'png') {
    blob = await toBlob(canvas, type);
  } else {
    blob = await toBlob(canvas, type, 0.95);
    if (blob && maxB && blob.size > maxB) {
      let lo = 0.01, hi = 0.95, best = null;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2, t = await toBlob(canvas, type, mid);
        if (t && t.size <= maxB) { best = t; lo = mid; } else hi = mid;
      }
      blob = best || await toBlob(canvas, type, 0.01);
    }
  }
  if (!blob) throw new Error('Encoding failed');
  if (maxB && blob.size > maxB) {
    ok = false;
    note = o.fmt === 'png' ? 'PNG cannot be compressed to a target size. Switch to JPG.' : 'Could not reach the size limit at these dimensions. Try smaller pixel dimensions.';
  }
  if (blob.type !== type) { ok = false; note = 'Your browser cannot create this format, so a PNG was made instead.'; }
  else if (minB && blob.size < minB) {
    if (o.fmt === 'jpg') {
      const target = (!maxB || minB + 64 <= maxB) ? minB + 64 : minB;
      blob = new Blob([blob, new Uint8Array(target - blob.size)], { type });
    } else { ok = false; note = (note ? note + ' ' : '') + 'Minimum size can only be reached with JPG.'; }
  }
  return { blob, ok, note };
}
async function processItem(it, o) {
  it.status = 'working'; renderList();
  try {
    const canvas = draw(it, o);
    const enc = await encode(canvas, o);
    if (it.result) URL.revokeObjectURL(it.result.url);
    const ext = enc.blob.type === 'image/jpeg' ? 'jpg' : enc.blob.type === 'image/webp' ? 'webp' : 'png';
    const base = it.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_').slice(0, 40) || 'image';
    it.result = { blob: enc.blob, url: URL.createObjectURL(enc.blob), w: canvas.width, h: canvas.height, ok: enc.ok, note: enc.note, name: `${base}_${canvas.width}x${canvas.height}.${ext}` };
    it.status = 'done';
  } catch (err) {
    console.error(err); it.status = 'error'; it.error = 'This image could not be processed. Try a smaller image.';
  }
  renderList();
}

/* ---------- rendering ---------- */
function cardHTML(it) {
  const r = it.result, busy = ['loading', 'queued', 'working'].includes(it.status);
  let body;
  if (it.status === 'error') body = `<div class="note bad">${esc(it.error)}</div>`;
  else if (r) {
    const saved = Math.round((1 - r.blob.size / it.file.size) * 100);
    body = `<div class="chips"><span class="chip">${fmtSize(it.file.size)} → <b>${fmtSize(r.blob.size)}</b></span><span class="chip">${r.w} × ${r.h} px</span>${saved > 0 ? `<span class="chip good">−${saved}%</span>` : ''}</div>` +
      (r.note ? `<div class="note ${r.ok ? 'warn' : 'bad'}">${esc(r.note)}</div>` : '');
  } else body = `<div class="chips"><span class="chip">${fmtSize(it.file.size)}</span><span class="chip">Preparing…</span></div>`;
  const dl = r ? `<a class="btn primary small" href="${r.url}" download="${esc(r.name)}">Download</a>` : '';
  return `<article class="item${busy ? ' busy' : ''}" data-id="${it.id}">
    <button class="thumb" data-act="view" type="button" aria-label="Preview ${esc(it.name)}"><img src="${r ? r.url : it.origUrl}" alt=""></button>
    <div class="meta"><div class="name" title="${esc(it.name)}">${esc(it.name)}</div>${body}</div>
    <div class="actions">${dl}<button class="icon-btn" data-act="rotate" type="button" title="Rotate 90°" aria-label="Rotate">↻</button><button class="icon-btn" data-act="remove" type="button" title="Remove" aria-label="Remove">✕</button></div>
  </article>`;
}
function renderSummary() {
  const done = items.filter(i => i.result);
  $('#summary').textContent = items.length
    ? `${items.length} image${items.length > 1 ? 's' : ''} · ${done.length} ready` + (done.length ? ` · ${fmtSize(done.reduce((a, i) => a + i.result.blob.size, 0))} total` : '')
    : '';
  $('#zipBtn').hidden = done.length < 2;
  $('#clearBtn').hidden = !items.length;
}
function renderList() {
  $('#empty').hidden = items.length > 0;
  $('#results').innerHTML = items.map(cardHTML).join('');
  renderSummary();
}
function removeItem(it) {
  URL.revokeObjectURL(it.origUrl); if (it.result) URL.revokeObjectURL(it.result.url);
  items.splice(items.indexOf(it), 1); renderList();
}
$('#results').addEventListener('click', e => {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const it = items.find(i => i.id === +btn.closest('.item').dataset.id); if (!it) return;
  const act = btn.dataset.act;
  if (act === 'remove') removeItem(it);
  else if (act === 'view') openLightbox(it);
  else if (act === 'rotate' && it.img) {
    it.rot = (it.rot + 90) % 360;
    const o = getOptions(); if (checkOptions(o)) processItem(it, o);
  }
});
$('#clearBtn').addEventListener('click', () => { items.slice().forEach(removeItem); });

/* ---------- lightbox ---------- */
const lb = $('#lightbox'); let lbItem = null;
function showLb(v) {
  const it = lbItem, r = it.result, useRes = v === 'result' && r;
  $('#lbImg').src = useRes ? r.url : it.origUrl;
  $$('#lbSeg button').forEach(b => { const on = b.dataset.v === (useRes ? 'result' : 'orig'); b.classList.toggle('primary', on); b.classList.toggle('ghost', !on); });
  $('#lbInfo').textContent = useRes ? `${r.w} × ${r.h} px · ${fmtSize(r.blob.size)}` : `${it.img ? it.img.naturalWidth + ' × ' + it.img.naturalHeight + ' px · ' : ''}${fmtSize(it.file.size)}`;
}
function openLightbox(it) { if (!lb.showModal) return; lbItem = it; showLb(it.result ? 'result' : 'orig'); lb.showModal(); }
$('#lbSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showLb(b.dataset.v); });
$('#lbClose').addEventListener('click', () => lb.close());
lb.addEventListener('click', e => { if (e.target === lb) lb.close(); });

/* ---------- ZIP (store-only, no library needed) ---------- */
const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function makeZip(files) {
  const enc = new TextEncoder(), chunks = [], central = []; let offset = 0;
  for (const f of files) {
    const data = new Uint8Array(await f.blob.arrayBuffer()), name = enc.encode(f.name), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    chunks.push(lh, name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(4, 0, true); end.setUint16(6, 0, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true); end.setUint16(20, 0, true);
  return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
$('#zipBtn').addEventListener('click', async () => {
  const used = new Set();
  const files = items.filter(i => i.result).map(i => {
    let n = i.result.name, k = 1;
    while (used.has(n)) { k++; n = i.result.name.replace(/(\.\w+)$/, `_${k}$1`); }
    used.add(n); return { name: n, blob: i.result.blob };
  });
  if (!files.length) return;
  downloadBlob(await makeZip(files), 'resized-images.zip'); toast('ZIP downloaded ✓');
});

/* ---------- theme, install, service worker ---------- */
function setTheme(t) {
  document.documentElement.dataset.theme = t; store.set('psr_theme', t);
  $('meta[name=theme-color]').content = t === 'dark' ? '#07070b' : '#faf6ec';
}
$('#themeBtn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
let deferredPrompt;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => {
  if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice;
  deferredPrompt = null; $('#installBtn').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#installBtn').hidden = true; toast('App installed 🎉'); });
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ---------- init ---------- */
(function init() {
  setTheme(store.get('psr_theme', 'dark'));
  buildPresets();
  const s = { ...DEFAULTS, ...store.get('psr_settings', {}) };
  applyValues(s); setTab(s.tab || 'photo');
  const o = getOptions();
  $('#fitHint').textContent = FIT_HINTS[o.fit];
  $('#focusField').hidden = o.fit !== 'crop';
  $('#year').textContent = new Date().getFullYear();
})();
})();
