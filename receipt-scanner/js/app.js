import { db, newId } from './db.js';
import { parseReceipt } from './parse.js';
import { recognize, warmUp } from './ocr.js';
import {
  fullSheet, quickbooksSheet, xeroSheet, makeZip, imageName, usDate, statusLabel,
} from './export.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (n) => (n == null || n === '' || Number.isNaN(+n) ? '—' : fmt.format(+n));

const DEFAULT_SETTINGS = {
  entities: [
    'Total Fuze Spine & Pain Center', 'D2D Properties', 'Lois Taylor Institute of Excellence',
    'Campaign - HD 143', 'Personal',
  ],
  defaultEntity: 'Total Fuze Spine & Pain Center',
  categories: [
    'Advertising & Marketing', 'Auto & Fuel', 'Bank Fees', 'Contractors & Labor', 'Equipment',
    'Insurance', 'Meals', 'Medical Supplies', 'Office Supplies', 'Postage & Shipping',
    'Professional Services', 'Rent & Lease', 'Repairs & Maintenance', 'Software & Subscriptions',
    'Supplies & Materials', 'Taxes & Licenses', 'Training & Education', 'Travel',
    'Utilities & Phone', 'Other',
  ],
};

const state = {
  receipts: [],
  settings: DEFAULT_SETTINGS,
  rules: {},
  current: null, // receipt being edited
  currentBlob: null,
  imgUrl: null,
  tab: 'list',
  dirty: new Set(), // fields the user typed into during this edit
};

// ---------------- utilities ----------------
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}
const merchantKey = (m) => (m || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 14);
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const recDate = (r) => r.date || (r.createdAt || '').slice(0, 10);

async function loadImage(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall through */ }
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}

function toCanvas(src, maxSide, rotate = 0) {
  const w0 = src.width, h0 = src.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
  const c = document.createElement('canvas');
  const turn = rotate % 180 !== 0;
  c.width = turn ? h : w; c.height = turn ? w : h;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}
const canvasBlob = (c, q = 0.85) => new Promise((r) => c.toBlob(r, 'image/jpeg', q));

async function share(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return true; } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}

// ---------------- navigation ----------------
const TITLES = { list: 'Receipts', edit: 'Review receipt', export: 'Export', settings: 'Settings' };
function show(tab) {
  state.tab = tab;
  for (const v of $$('.view')) v.hidden = v.id !== `view-${tab}`;
  $$('.tabbar [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('#title').textContent = TITLES[tab];
  $('#btn-back').hidden = tab !== 'edit';
  if (tab === 'list') renderList();
  if (tab === 'export') renderExport();
  if (tab === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

// ---------------- list ----------------
function filtered() {
  const q = $('#q').value.trim().toLowerCase();
  const ent = $('#f-entity').value, st = $('#f-status').value;
  return state.receipts.filter((r) => (!ent || r.entity === ent) && (!st || r.status === st)
    && (!q || [r.merchant, r.notes, r.category, r.entity, r.payment, r.total && r.total.toFixed(2)]
      .some((v) => v && String(v).toLowerCase().includes(q))))
    .sort((a, b) => recDate(b).localeCompare(recDate(a)) || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function renderList() {
  const list = $('#list');
  const rows = filtered();
  const month = todayISO().slice(0, 7);
  const thisMonth = state.receipts.filter((r) => recDate(r).startsWith(month));
  const review = state.receipts.filter((r) => r.status === 'review').length;
  $('#summary').innerHTML = `
    <div class="stat"><b>${money(thisMonth.reduce((s, r) => s + (r.total || 0), 0))}</b><small>This month (${thisMonth.length})</small></div>
    <div class="stat"><b>${state.receipts.length}</b><small>Total receipts</small></div>
    <div class="stat ${review ? 'attn' : ''}"><b>${review}</b><small>Need review</small></div>`;
  $('#empty').hidden = state.receipts.length > 0;
  $('.filters').hidden = state.receipts.length === 0;

  const groups = new Map();
  for (const r of rows) {
    const k = recDate(r).slice(0, 7) || 'Undated';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const frag = document.createDocumentFragment();
  for (const [k, items] of groups) {
    const head = document.createElement('div');
    head.className = 'month';
    const label = k === 'Undated' ? k
      : new Date(`${k}-01T12:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    head.innerHTML = `<span>${label}</span><span>${money(items.reduce((s, r) => s + (r.total || 0), 0))}</span>`;
    frag.appendChild(head);
    for (const r of items) {
      const b = document.createElement('button');
      b.className = 'item';
      b.innerHTML = `${r.thumb ? `<img src="${r.thumb}" alt="">` : '<div class="noimg"></div>'}
        <div class="mid"><div class="m"></div><div class="s"></div></div>
        <div class="amt">${money(r.total)}<br><span class="badge ${r.status}">${statusLabel(r.status)}</span></div>`;
      $('.m', b).textContent = r.merchant || 'Unknown merchant';
      $('.s', b).textContent = [r.date ? usDate(r.date) : 'No date', r.category, r.entity].filter(Boolean).join(' · ');
      b.onclick = () => openReceipt(r.id);
      frag.appendChild(b);
    }
  }
  list.replaceChildren(frag);
  if (state.receipts.length && !rows.length) list.innerHTML = '<p class="empty">No receipts match these filters.</p>';
}

// ---------------- scanning ----------------
async function ingest(file, { interactive }) {
  const bmp = await loadImage(file);
  const full = toCanvas(bmp, 1800);
  const blob = await canvasBlob(full, 0.82);
  const thumb = toCanvas(bmp, 120).toDataURL('image/jpeg', 0.6);
  const rec = {
    id: newId(), status: 'review', createdAt: new Date().toISOString(),
    merchant: '', date: '', total: null, subtotal: null, tax: null, tip: null,
    category: '', entity: state.settings.defaultEntity || '', payment: '', notes: '', ocrText: '', thumb,
  };
  await db.saveReceipt(rec, blob); // saved immediately so nothing is lost
  state.receipts.push(rec);
  if (interactive) {
    await openReceipt(rec.id, blob);
    await runOcr(full);
  } else {
    const text = await recognize(full);
    applyOcr(rec, text);
    await db.saveReceipt(rec);
  }
  persistStorage();
}

function applyOcr(rec, text, skip = new Set()) {
  const p = parseReceipt(text);
  rec.ocrText = text;
  const rule = state.rules[merchantKey(p.merchant)];
  const set = (k, v) => { if (!skip.has(k) && v != null && v !== '') rec[k] = v; };
  set('merchant', rule?.merchant || p.merchant);
  set('date', p.date);
  set('total', p.total);
  set('subtotal', p.subtotal);
  set('tax', p.tax);
  set('tip', p.tip);
  set('payment', p.payment);
  set('category', rule?.category || (state.settings.categories.includes(p.category) ? p.category : ''));
  if (rule?.entity && state.settings.entities.includes(rule.entity)) set('entity', rule.entity);
}

async function runOcr(canvas) {
  const st = $('#ocr-status'); const bar = $('#ocr-bar'); const txt = $('#ocr-text');
  st.hidden = false; bar.style.width = '5%'; txt.textContent = 'Loading text reader…';
  const id = state.current.id;
  try {
    const text = await recognize(canvas, (m) => {
      if (m.status === 'recognizing text') { bar.style.width = `${10 + m.progress * 90}%`; txt.textContent = 'Reading receipt…'; }
      else if (m.status) txt.textContent = m.status === 'loading language traineddata' ? 'Loading text reader (first time only)…' : 'Preparing…';
    });
    if (state.current?.id !== id) return; // user moved on
    readForm();
    applyOcr(state.current, text, state.dirty);
    fillForm(state.current);
    await db.saveReceipt(state.current);
    syncCurrent();
    checkDuplicate();
    toast(state.current.total ? 'Receipt read. Check the fields, then Save.' : 'Could not find a total. Please fill it in.');
  } catch (e) {
    console.error(e);
    toast('Text reading failed. You can still type the details in.');
  } finally {
    st.hidden = true;
  }
}

async function handleFiles(files, interactive) {
  files = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name));
  if (!files.length) return;
  try {
    if (files.length === 1 && interactive) return await ingest(files[0], { interactive: true });
    show('list');
    for (let i = 0; i < files.length; i++) {
      toast(`Reading receipt ${i + 1} of ${files.length}…`, 60000);
      await ingest(files[i], { interactive: false });
      renderList();
    }
    toast(`${files.length} receipts added. Tap each one to review it.`, 4000);
  } catch (e) {
    console.error(e);
    toast(`Could not process that photo: ${e.message}`);
  }
}

// ---------------- edit ----------------
function fillSelect(sel, options, value, blank) {
  const opts = [...options];
  if (value && !opts.includes(value)) opts.push(value);
  sel.innerHTML = (blank ? `<option value="">${blank}</option>` : '')
    + opts.map((o) => `<option>${o.replace(/</g, '&lt;')}</option>`).join('');
  sel.value = value || '';
}

function fillForm(r) {
  const f = $('#edit-form');
  for (const k of ['merchant', 'date', 'payment', 'notes', 'status']) f[k].value = r[k] || '';
  for (const k of ['total', 'tax', 'tip']) f[k].value = r[k] == null ? '' : (+r[k]).toFixed(2);
  fillSelect(f.category, state.settings.categories, r.category, 'Choose category…');
  fillSelect(f.entity, state.settings.entities, r.entity, 'Choose business…');
  $('#e-raw').textContent = r.ocrText || '(not read yet)';
}

function readForm() {
  const f = $('#edit-form'); const r = state.current;
  for (const k of ['merchant', 'date', 'payment', 'notes', 'status', 'category', 'entity']) r[k] = f[k].value.trim();
  for (const k of ['total', 'tax', 'tip']) r[k] = f[k].value === '' ? null : Math.round(parseFloat(f[k].value) * 100) / 100;
}

function checkDuplicate() {
  const r = state.current; const w = $('#dup-warning');
  const dup = r.total && r.date && state.receipts.find((o) => o.id !== r.id && o.date === r.date && o.total === r.total);
  w.hidden = !dup;
  if (dup) w.textContent = `Possible duplicate: ${dup.merchant || 'a receipt'} on ${usDate(dup.date)} for ${money(dup.total)} is already saved.`;
}

async function openReceipt(id, blob) {
  const rec = await db.getReceipt(id);
  if (!rec) return;
  state.current = rec;
  state.dirty = new Set();
  state.currentBlob = blob || await db.getImage(id);
  if (state.imgUrl) URL.revokeObjectURL(state.imgUrl);
  state.imgUrl = state.currentBlob ? URL.createObjectURL(state.currentBlob) : '';
  $('#e-img').src = state.imgUrl;
  $('.img-wrap').classList.remove('zoom');
  fillForm(rec);
  checkDuplicate();
  show('edit');
}

async function saveCurrent() {
  const f = $('#edit-form');
  if (!f.reportValidity()) return false;
  readForm();
  const r = state.current;
  if (r.status === 'review') r.status = 'ready';
  await db.saveReceipt(r);
  if (r.merchant && (r.category || r.entity)) {
    state.rules[merchantKey(r.merchant)] = { merchant: r.merchant, category: r.category, entity: r.entity };
    await db.setMeta('rules', state.rules);
  }
  syncCurrent();
  return true;
}

function syncCurrent() {
  const i = state.receipts.findIndex((o) => o.id === state.current.id);
  if (i >= 0) state.receipts[i] = state.current;
}

async function rereadCurrent(rotate) {
  if (!state.currentBlob) return;
  const bmp = await loadImage(state.currentBlob);
  const c = toCanvas(bmp, 1800, rotate);
  if (rotate) {
    state.currentBlob = await canvasBlob(c, 0.85);
    state.current.thumb = toCanvas(c, 120).toDataURL('image/jpeg', 0.6);
    await db.saveReceipt(state.current, state.currentBlob);
    syncCurrent();
    URL.revokeObjectURL(state.imgUrl);
    state.imgUrl = URL.createObjectURL(state.currentBlob);
    $('#e-img').src = state.imgUrl;
  }
  await runOcr(c);
}

function copyField(which) {
  readForm();
  const r = state.current;
  const vals = {
    date: usDate(r.date), merchant: r.merchant, total: r.total == null ? '' : r.total.toFixed(2), category: r.category,
    row: [usDate(r.date), r.merchant, r.total == null ? '' : r.total.toFixed(2), r.category, r.entity, r.payment, r.notes].join('\t'),
  };
  navigator.clipboard.writeText(vals[which] || '').then(
    () => toast(which === 'row' ? 'Row copied. Paste into a spreadsheet.' : `Copied: ${vals[which] || '(empty)'}`),
    () => toast('Copy not allowed here'),
  );
}

// ---------------- export ----------------
function rangeDates(v) {
  const now = new Date(); const y = now.getFullYear(); const m = now.getMonth();
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const q = Math.floor(m / 3);
  switch (v) {
    case 'this-month': return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    case 'last-month': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case 'this-quarter': return [iso(new Date(y, q * 3, 1)), iso(new Date(y, q * 3 + 3, 0))];
    case 'last-quarter': return [iso(new Date(y, q * 3 - 3, 1)), iso(new Date(y, q * 3, 0))];
    case 'ytd': return [`${y}-01-01`, iso(now)];
    case 'last-year': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    case 'custom': return [$('#x-from').value || '0000', $('#x-to').value || '9999'];
    default: return ['0000', '9999'];
  }
}

function exportSelection() {
  const [from, to] = rangeDates($('#x-range').value);
  const ent = $('#x-entity').value; const st = $('#x-status').value;
  return state.receipts.filter((r) => {
    const d = recDate(r);
    if (d < from || d > to) return false;
    if (ent && r.entity !== ent) return false;
    if (st === 'not-exported' && r.status === 'exported') return false;
    if (st === 'ready' && r.status !== 'ready') return false;
    return true;
  }).sort((a, b) => recDate(a).localeCompare(recDate(b)));
}

function renderExport() {
  fillSelect($('#x-entity'), state.settings.entities, $('#x-entity').value, 'All businesses');
  $('#x-custom').hidden = $('#x-range').value !== 'custom';
  const sel = exportSelection();
  const review = sel.filter((r) => r.status === 'review').length;
  $('#x-preview').textContent = `${sel.length} receipt${sel.length === 1 ? '' : 's'} · ${money(sel.reduce((s, r) => s + (r.total || 0), 0))}`
    + (review ? ` · ${review} still need review` : '');
  db.getMeta('lastBackup', null).then((d) => {
    $('#last-backup').textContent = d ? `Last backup: ${new Date(d).toLocaleString()}` : 'No backup yet.';
  });
}

async function doExport(kind) {
  const sel = exportSelection();
  if (!sel.length) return toast('No receipts match. Change the date range or filters.');
  const stamp = todayISO();
  const ent = $('#x-entity').value;
  const tag = ent ? `${ent.replace(/[^\w]+/g, '-')}_` : '';
  let blob; let name;
  if (kind === 'sheet') { blob = new Blob([fullSheet(sel)], { type: 'text/csv' }); name = `receipts_${tag}${stamp}.csv`; }
  if (kind === 'qbo') { blob = new Blob([quickbooksSheet(sel)], { type: 'text/csv' }); name = `quickbooks_${tag}${stamp}.csv`; }
  if (kind === 'xero') { blob = new Blob([xeroSheet(sel)], { type: 'text/csv' }); name = `xero_${tag}${stamp}.csv`; }
  if (kind === 'zip') {
    toast('Building ZIP…', 30000);
    const files = [{ name: 'receipts.csv', data: fullSheet(sel) }];
    for (const r of sel) {
      const img = await db.getImage(r.id);
      if (img) files.push({ name: `images/${imageName(r)}`, data: img });
    }
    blob = await makeZip(files); name = `receipts_${tag}${stamp}.zip`;
  }
  const done = await share(blob, name);
  if (done && $('#x-mark').checked) {
    for (const r of sel) r.status = 'exported';
    await db.updateMany(sel);
  }
  if (done) toast(`Exported ${sel.length} receipt${sel.length === 1 ? '' : 's'}`);
  renderExport();
}

const blobToDataURL = (b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });

async function backup() {
  toast('Preparing backup…', 30000);
  const receipts = [];
  for (const r of state.receipts) {
    const img = await db.getImage(r.id);
    receipts.push({ ...r, image: img ? await blobToDataURL(img) : null });
  }
  const data = JSON.stringify({ app: 'receipt-scanner', version: 1, exportedAt: new Date().toISOString(), settings: state.settings, rules: state.rules, receipts });
  const ok = await share(new Blob([data], { type: 'application/json' }), `receipts-backup_${todayISO()}.json`);
  if (ok) { await db.setMeta('lastBackup', new Date().toISOString()); toast('Backup saved'); }
  renderExport();
}

async function restore(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'receipt-scanner') throw new Error('Not a receipt scanner backup');
    let added = 0;
    const have = new Set(state.receipts.map((r) => r.id));
    for (const r of data.receipts) {
      const { image, ...rec } = r;
      if (have.has(rec.id)) continue;
      const blob = image ? await (await fetch(image)).blob() : null;
      await db.saveReceipt(rec, blob); added++;
    }
    if (data.settings) { state.settings = { ...DEFAULT_SETTINGS, ...data.settings }; await db.setMeta('settings', state.settings); }
    if (data.rules) { state.rules = { ...data.rules, ...state.rules }; await db.setMeta('rules', state.rules); }
    state.receipts = await db.allReceipts();
    toast(`Restored ${added} receipts${data.receipts.length - added ? ` (${data.receipts.length - added} already here)` : ''}`, 4000);
    renderExport();
  } catch (e) {
    toast(`Restore failed: ${e.message}`);
  }
}

// ---------------- settings ----------------
function renderSettings() {
  $('#s-entities').value = state.settings.entities.join('\n');
  $('#s-categories').value = state.settings.categories.join('\n');
  fillSelect($('#s-default-entity'), state.settings.entities, state.settings.defaultEntity, 'None');
  $('#s-rules-count').textContent = `${Object.keys(state.rules).length} merchants learned.`;
  navigator.storage?.estimate?.().then((e) => {
    $('#storage-info').textContent = `Using ${(e.usage / 1048576).toFixed(1)} MB on this device.`;
  });
}

async function saveSettings() {
  const lines = (s) => [...new Set(s.split('\n').map((l) => l.trim()).filter(Boolean))];
  const entities = lines($('#s-entities').value);
  const categories = lines($('#s-categories').value);
  if (!entities.length || !categories.length) return toast('Need at least one business and one category');
  let def = $('#s-default-entity').value;
  if (!entities.includes(def)) def = entities[0];
  state.settings = { entities, categories, defaultEntity: def };
  await db.setMeta('settings', state.settings);
  populateFilters();
  renderSettings();
  toast('Settings saved');
}

function populateFilters() {
  fillSelect($('#f-entity'), state.settings.entities, $('#f-entity').value, 'All businesses');
}

let persistAsked = false;
function persistStorage() {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

// ---------------- install prompts ----------------
function setupInstall() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !standalone && !localStorage.getItem('hide-ios-hint')) $('#ios-hint').hidden = false;
  $$('[data-dismiss]').forEach((b) => b.onclick = () => { $(`#${b.dataset.dismiss}`).hidden = true; localStorage.setItem('hide-ios-hint', '1'); });
  let deferred;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#btn-install').hidden = false; });
  $('#btn-install').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#btn-install').hidden = true; };
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ---------------- wire up ----------------
async function init() {
  state.settings = { ...DEFAULT_SETTINGS, ...(await db.getMeta('settings', {})) };
  state.rules = await db.getMeta('rules', {});
  state.receipts = await db.allReceipts();
  populateFilters();
  setupInstall();

  $$('.tabbar [data-tab]').forEach((b) => b.onclick = () => show(b.dataset.tab));
  $('#btn-scan').onclick = () => { warmUp(); $('#cam').click(); };
  $('#empty-upload').onclick = () => $('#lib').click();
  $('#cam').onchange = (e) => { handleFiles(e.target.files, true); e.target.value = ''; };
  $('#lib').onchange = (e) => { handleFiles(e.target.files, true); e.target.value = ''; };
  $('#btn-back').onclick = () => show('list');
  ['#q', '#f-entity', '#f-status'].forEach((s) => $(s).addEventListener('input', renderList));

  const form = $('#edit-form');
  form.addEventListener('input', (e) => { if (e.target.name) state.dirty.add(e.target.name); if (['date', 'total'].includes(e.target.name)) { readForm(); checkDuplicate(); } });
  form.onsubmit = async (e) => { e.preventDefault(); if (await saveCurrent()) { toast('Saved'); show('list'); } };
  $('#btn-save-next').onclick = async () => { if (await saveCurrent()) { toast('Saved'); show('list'); $('#cam').click(); } };
  $('#btn-delete').onclick = async () => {
    if (!confirm('Delete this receipt and its photo?')) return;
    await db.deleteReceipt(state.current.id);
    state.receipts = state.receipts.filter((r) => r.id !== state.current.id);
    toast('Deleted'); show('list');
  };
  $('#btn-rotate').onclick = () => rereadCurrent(90);
  $('#btn-reread').onclick = () => { state.dirty = new Set(); rereadCurrent(0); };
  $('#e-img').onclick = () => $('.img-wrap').classList.toggle('zoom');
  $$('[data-copy]').forEach((b) => b.onclick = () => copyField(b.dataset.copy));

  ['#x-range', '#x-entity', '#x-status', '#x-from', '#x-to'].forEach((s) => $(s).addEventListener('input', renderExport));
  $$('[data-export]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await doExport(b.dataset.export); } catch (e) { console.error(e); toast(`Export failed: ${e.message}`); }
    b.disabled = false;
  });
  $('#btn-backup').onclick = backup;
  $('#btn-restore').onclick = () => $('#restore-file').click();
  $('#restore-file').onchange = (e) => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; };
  $('#btn-save-settings').onclick = saveSettings;
  $('#btn-clear-rules').onclick = async () => {
    if (!confirm('Forget all learned merchants?')) return;
    state.rules = {}; await db.setMeta('rules', {}); renderSettings();
  };

  show('list');
  // Preload the OCR engine in the background so the first scan is fast and
  // works offline (the service worker caches the files as they load).
  (window.requestIdleCallback || ((f) => setTimeout(f, 2000)))(() => warmUp());
}

init().catch((e) => { console.error(e); document.body.insertAdjacentHTML('afterbegin', `<p class="warn">App failed to start: ${e.message}</p>`); });
