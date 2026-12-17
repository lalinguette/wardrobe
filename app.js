'use strict';

// ---------- state & helpers ----------
const S = {
  items: [], outfits: [], settings: null, lastBackup: null,
  filter: { cat: 'all', q: '', archived: false, sort: 'recent' },
  calMonth: null,
};
const CAT_ORDER = ['outerwear', 'dress', 'top', 'other', 'bottom', 'swim', 'shoes', 'bag', 'accessory'];
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const isoDate = d => d.toLocaleDateString('sv-SE');
const today = () => isoDate(new Date());
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return isoDate(d); };
const monthsAgo = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return isoDate(d); };
const fmtDate = iso => iso ? new Date(iso + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–';
const num = v => (v === '' || v == null || isNaN(Number(v))) ? null : Number(v);
const money = n => n == null || isNaN(n) ? '–' : Number(n).toLocaleString(undefined, { style: 'currency', currency: S.settings.currency || 'EUR' });
const pct = n => n == null || isNaN(n) ? '–' : `${Math.round(n * 10) / 10}%`;
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const byId = id => S.items.find(i => i.id === id);

function view(html) { $('#view').innerHTML = html; }
function setHeader(title, actions = '') { $('#title').textContent = title; $('#top-actions').innerHTML = actions; }
async function setMeta(key, value) { await DB.put('meta', { key, value }); }

// wear counts only include dates up to today (future = planned)
function wearStats() {
  const t = today(), m = new Map();
  for (const o of S.outfits) {
    if (o.date > t) continue;
    for (const id of o.itemIds) {
      const s = m.get(id) || { count: 0, last: null };
      s.count++;
      if (!s.last || o.date > s.last) s.last = o.date;
      m.set(id, s);
    }
  }
  return id => m.get(id) || { count: 0, last: null };
}
function fibreClass(f) {
  const lf = String(f || '').trim().toLowerCase();
  for (const [cls, list] of Object.entries(S.settings.fibres)) if (list.some(x => x.toLowerCase() === lf)) return cls;
  return 'unknown';
}
function classShares(item) {
  const r = { natural: 0, artificial: 0, synthetic: 0, unknown: 0 };
  for (const m of item.materials || []) r[fibreClass(m.fibre)] += Number(m.pct) || 0;
  return r;
}
const hasMaterials = i => (i.materials || []).some(m => m.fibre && Number(m.pct) > 0);
const plasticOf = i => hasMaterials(i) ? classShares(i).synthetic : null;
const isActive = i => !i.dateArchived;

// ---------- photos ----------
const urlCache = new Map();
async function photoURL(id, kind = 'thumb') {
  const k = id + kind;
  if (urlCache.has(k)) return urlCache.get(k);
  const p = await DB.get('photos', id);
  if (!p) return '';
  const u = URL.createObjectURL(p[kind] || p.full);
  urlCache.set(k, u);
  return u;
}
function hydratePhotos(root = document) {
  $$('img[data-photo]', root).forEach(async img => {
    if (img.dataset.loaded) return;
    img.dataset.loaded = 1;
    img.src = await photoURL(img.dataset.photo, img.dataset.kind || 'thumb');
  });
}
async function resize(file, max, quality) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', quality));
}
async function savePhoto(file) {
  const id = uid();
  await DB.put('photos', { id, full: await resize(file, 1600, 0.82), thumb: await resize(file, 400, 0.75) });
  return id;
}
async function cleanupPhotos() {
  const used = new Set();
  S.items.forEach(i => (i.photos || []).forEach(p => used.add(p)));
  S.outfits.forEach(o => o.photo && used.add(o.photo));
  for (const k of await DB.keys('photos')) if (!used.has(k)) await DB.del('photos', k);
}
const img = (pid, kind = 'thumb', cls = '') => pid
  ? `<img class="${cls}" data-photo="${esc(pid)}" data-kind="${kind}" alt="">`
  : `<div class="noimg ${cls}">no photo</div>`;

// ---------- router ----------
const routes = [
  [/^#\/items$/, viewItems],
  [/^#\/new$/, () => viewEdit(null)],
  [/^#\/item\/(\w+)$/, viewItem],
  [/^#\/edit\/(\w+)$/, viewEdit],
  [/^#\/calendar$/, viewCalendar],
  [/^#\/day\/(\d{4}-\d\d-\d\d)$/, viewDay],
  [/^#\/outfit\/(\d{4}-\d\d-\d\d)\/(\w+)$/, viewOutfitEdit],
  [/^#\/stats$/, viewStats],
  [/^#\/settings$/, viewSettings],
];
async function route() {
  const h = location.hash || '#/items';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (!m) continue;
    const tab = h.match(/^#\/(\w+)/)[1];
    const tabKey = { new: 'item', items: 'item', edit: 'item', day: 'calendar', outfit: 'calendar' }[tab] || tab;
    $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tabKey));
    window.scrollTo(0, 0);
    await fn(...m.slice(1));
    hydratePhotos();
    renderBanner();
    return;
  }
  location.hash = '#/items';
}
function renderBanner() {
  const days = S.lastBackup ? (new Date(today()) - new Date(S.lastBackup)) / 864e5 : Infinity;
  const show = S.items.length > 0 && days >= S.settings.backupReminderDays && location.hash !== '#/settings';
  $('#banner').innerHTML = show
    ? `<a href="#/settings">${S.lastBackup ? `Last backup ${Math.floor(days)} days ago.` : 'No backup yet.'} Back up now →</a>` : '';
}

// ---------- items list ----------
function viewItems() {
  const f = S.filter, w = wearStats();
  let list = S.items.filter(i => f.archived ? !isActive(i) : isActive(i));
  if (f.cat !== 'all') list = list.filter(i => i.category === f.cat);
  if (f.q) {
    const q = f.q.toLowerCase();
    list = list.filter(i => [i.name, i.brand, i.subcategory, i.size, i.origin, ...(i.colors || []), ...(i.structures || []), ...(i.materials || []).map(m => m.fibre)]
      .join(' ').toLowerCase().includes(q));
  }
  const sorters = {
    recent: (a, b) => (b.dateAcquired || '').localeCompare(a.dateAcquired || ''),
    name: (a, b) => (a.name || '').localeCompare(b.name || ''),
    most: (a, b) => w(b.id).count - w(a.id).count,
    least: (a, b) => w(a.id).count - w(b.id).count,
    lastworn: (a, b) => (w(a.id).last || '').localeCompare(w(b.id).last || ''),
  };
  list.sort(sorters[f.sort]);
  const sortOpts = { recent: 'Newest', name: 'Name', most: 'Most worn', least: 'Least worn', lastworn: 'Longest unworn' };

  setHeader('Items', `<a class="btn primary" href="#/new">+ Add</a>`);
  view(`
    <div class="toolbar">
      <input type="search" id="q" placeholder="Search name, brand, colour, fibre…" value="${esc(f.q)}">
      <select id="sort">${Object.entries(sortOpts).map(([k, v]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    </div>
    <div class="chips">${['all', ...Object.keys(S.settings.categories)].map(c =>
      `<button class="chip ${f.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="row-between">
      <span class="muted">${list.length} item${list.length === 1 ? '' : 's'}</span>
      <label class="check"><input type="checkbox" id="arch" ${f.archived ? 'checked' : ''}> archived</label>
    </div>
    <div class="grid">${list.map(i => {
      const s = w(i.id);
      return `<a class="card" href="#/item/${i.id}">${img(i.photos?.[0])}
        <div class="card-t"><b>${esc(i.name || 'Untitled')}</b><span>${esc(i.brand || i.subcategory || '')}</span>
        <span class="muted">${s.count}× worn</span></div></a>`;
    }).join('') || `<p class="empty">${S.items.length ? 'Nothing matches.' : 'No items yet. Tap “+ Add”.'}</p>`}</div>`);

  $('#q').oninput = e => {
    f.q = e.target.value; viewItems(); hydratePhotos();
    const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length);
  };
  $('#sort').onchange = e => { f.sort = e.target.value; route(); };
  $('#arch').onchange = e => { f.archived = e.target.checked; route(); };
  $$('[data-cat]').forEach(b => b.onclick = () => { f.cat = b.dataset.cat; route(); });
}

// ---------- item detail ----------
function viewItem(id) {
  const i = byId(id);
  if (!i) return (location.hash = '#/items');
  const w = wearStats()(id);
  const t = today();
  const worn = S.outfits.filter(o => o.itemIds.includes(id)).sort((a, b) => b.date.localeCompare(a.date));
  const planned = worn.filter(o => o.date > t);
  const past = worn.filter(o => o.date <= t);
  const shares = classShares(i);
  const row = (k, v) => v === '' || v == null || (Array.isArray(v) && !v.length) ? '' : `<tr><th>${k}</th><td>${Array.isArray(v) ? v.map(esc).join(', ') : esc(v)}</td></tr>`;
  const matRows = (i.materials || []).filter(m => m.fibre).map(m => `${m.pct}% ${esc(m.fibre)} <span class="tag ${fibreClass(m.fibre)}">${fibreClass(m.fibre)}</span>`).join('<br>');

  setHeader(i.name || 'Untitled', `<a class="btn" href="#/edit/${id}">Edit</a>`);
  view(`
    <div class="gallery">${(i.photos || []).map(p => img(p, 'full')).join('') || img(null)}</div>
    <div class="kpis">
      <div><b>${w.count}</b><span>times worn</span></div>
      <div><b>${i.price != null && w.count ? money(i.price / w.count) : '–'}</b><span>cost / wear</span></div>
      <div><b>${w.last ? fmtDate(w.last) : 'never'}</b><span>last worn</span></div>
      <div><b>${pct(plasticOf(i))}</b><span>plastic</span></div>
    </div>
    <table class="props">
      ${row('Brand', i.brand)}
      ${row('Category', [i.category, i.subcategory].filter(Boolean).join(' › '))}
      ${row('Size', i.size)}
      ${row('Colours', i.colors)}
      ${matRows ? `<tr><th>Material</th><td>${matRows}</td></tr>` : ''}
      ${hasMaterials(i) ? `<tr><th>Fibre classes</th><td>${['natural', 'artificial', 'synthetic', 'unknown'].filter(k => shares[k]).map(k => `${shares[k]}% ${k}`).join(', ')}</td></tr>` : ''}
      ${row('Structure', i.structures)}
      ${row('Weight', i.gsm ? `${i.gsm} gsm` : '')}
      ${row('Origin', i.origin)}
      ${row('Source', i.source)}
      ${row('Secondhand', i.secondhand ? 'yes' : 'no')}
      ${row('Acquired', i.dateAcquired ? fmtDate(i.dateAcquired) : '')}
      ${row('Price', i.price != null ? money(i.price) : '')}
      ${row('Archived', i.dateArchived ? `${fmtDate(i.dateArchived)}${i.archiveReason ? ` (${i.archiveReason})` : ''}` : '')}
      ${row('Notes', i.notes)}
    </table>
    ${planned.length ? `<h3>Planned</h3><div class="datelist">${planned.reverse().map(o => `<a href="#/day/${o.date}">${fmtDate(o.date)}</a>`).join('')}</div>` : ''}
    <h3>Worn</h3>
    <div class="datelist">${past.map(o => `<a href="#/day/${o.date}">${fmtDate(o.date)}</a>`).join('') || '<span class="muted">Not worn yet.</span>'}</div>
    <div class="actions">
      ${isActive(i) ? `<button class="btn" id="archive">Archive…</button>` : `<button class="btn" id="unarchive">Unarchive</button>`}
      <button class="btn danger" id="delete">Delete</button>
    </div>`);

  if ($('#archive')) $('#archive').onclick = () => { location.hash = `#/edit/${id}`; setTimeout(() => { const el = $('[data-f="dateArchived"]'); if (el) { el.value = today(); el.dispatchEvent(new Event('input')); el.scrollIntoView({ block: 'center' }); } }, 50); };
  if ($('#unarchive')) $('#unarchive').onclick = async () => { i.dateArchived = null; i.archiveReason = ''; await DB.put('items', i); route(); };
  $('#delete').onclick = async () => {
    if (!confirm(`Delete “${i.name}” permanently?\nIt will also be removed from ${worn.length} outfit(s). Use Archive instead if you gave it away.`)) return;
    for (const o of worn) { o.itemIds = o.itemIds.filter(x => x !== id); await DB.put('outfits', o); }
    await DB.del('items', id);
    S.items = S.items.filter(x => x.id !== id);
    await cleanupPhotos();
    location.hash = '#/items';
  };
}

// ---------- item edit ----------
function chipPicker(name, options, selected) {
  const all = [...new Set([...options, ...selected])];
  return `<div class="chips wrap" data-chips="${name}">${all.map(o =>
    `<button type="button" class="chip ${selected.includes(o) ? 'on' : ''}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
}
function viewEdit(id) {
  const existing = id ? byId(id) : null;
  if (id && !existing) return (location.hash = '#/items');
  const cats = S.settings.categories;
  const d = existing ? structuredClone(existing) : {
    id: uid(), name: '', brand: '', category: S.filter.cat !== 'all' ? S.filter.cat : 'top', subcategory: '', size: '',
    colors: [], materials: [{ fibre: '', pct: 100 }], structures: [], gsm: null, origin: '', source: 'purchase',
    secondhand: false, dateAcquired: today(), price: null, dateArchived: null, archiveReason: '', notes: '', photos: [],
  };
  const allFibres = Object.values(S.settings.fibres).flat();
  const field = (label, f, type = 'text', extra = '') =>
    `<label>${label}<input type="${type}" data-f="${f}" value="${esc(d[f] ?? '')}" ${extra}></label>`;

  setHeader(existing ? 'Edit item' : 'New item', `<button class="btn primary" id="save">Save</button>`);
  view(`
    <form id="form" onsubmit="return false">
      <div id="photos"></div>
      <label class="btn file">+ Add photos<input type="file" accept="image/*" multiple id="addphoto" hidden></label>
      ${field('Name *', 'name', 'text', 'required')}
      ${field('Brand', 'brand', 'text', 'list="brands"')}
      <datalist id="brands">${[...new Set(S.items.map(i => i.brand).filter(Boolean))].sort().map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <div class="two">
        <label>Category<select data-f="category">${Object.keys(cats).map(c => `<option ${c === d.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label>Subcategory<select data-f="subcategory" id="subcat"></select></label>
      </div>
      <div class="two">${field('Size', 'size')}${field('Price', 'price', 'number', 'step="0.01" min="0" inputmode="decimal"')}</div>
      <fieldset><legend>Colours</legend>${chipPicker('colors', S.settings.colors, d.colors)}</fieldset>
      <fieldset><legend>Material <span id="matsum" class="muted"></span></legend>
        <div id="materials"></div>
        <button type="button" class="btn small" id="addmat">+ fibre</button>
        <datalist id="fibres">${allFibres.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
      </fieldset>
      <fieldset><legend>Structure / weave</legend>${chipPicker('structures', S.settings.structures, d.structures)}</fieldset>
      <div class="two">${field('Weight (gsm)', 'gsm', 'number', 'min="0" inputmode="numeric"')}${field('Origin', 'origin', 'text', 'list="origins"')}</div>
      <datalist id="origins">${[...new Set(S.items.map(i => i.origin).filter(Boolean))].sort().map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <div class="two">
        <label>Source<select data-f="source">${S.settings.sources.map(s => `<option ${s === d.source ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        <label class="check pad"><input type="checkbox" data-f="secondhand" ${d.secondhand ? 'checked' : ''}> secondhand</label>
      </div>
      ${field('Date acquired', 'dateAcquired', 'date')}
      <div class="two">
        ${field('Date archived', 'dateArchived', 'date')}
        <label>Archive reason<input data-f="archiveReason" list="reasons" value="${esc(d.archiveReason)}"></label>
      </div>
      <datalist id="reasons">${S.settings.archiveReasons.map(r => `<option value="${esc(r)}">`).join('')}</datalist>
      <label>Notes<textarea data-f="notes" rows="3">${esc(d.notes)}</textarea></label>
      <button class="btn primary block" id="save2">Save</button>
    </form>`);

  const renderSub = () => {
    const subs = cats[d.category] || [];
    if (d.subcategory && !subs.includes(d.subcategory)) subs.push(d.subcategory);
    $('#subcat').innerHTML = `<option value=""></option>` + subs.map(s => `<option ${s === d.subcategory ? 'selected' : ''}>${esc(s)}</option>`).join('');
  };
  const renderMats = () => {
    $('#materials').innerHTML = d.materials.map((m, k) => `
      <div class="matrow" data-k="${k}">
        <input type="number" class="pct" min="0" max="100" step="0.5" inputmode="decimal" value="${esc(m.pct)}"><span>%</span>
        <input class="fibre" list="fibres" placeholder="fibre" value="${esc(m.fibre)}">
        <span class="tag ${fibreClass(m.fibre)}">${m.fibre ? fibreClass(m.fibre) : ''}</span>
        <button type="button" class="x" aria-label="remove">×</button>
      </div>`).join('');
    updateSum();
    $$('.matrow').forEach(r => {
      const k = +r.dataset.k;
      $('.pct', r).oninput = e => { d.materials[k].pct = num(e.target.value) ?? ''; updateSum(); };
      $('.fibre', r).oninput = e => {
        d.materials[k].fibre = e.target.value;
        const tag = $('.tag', r), c = fibreClass(e.target.value);
        tag.className = `tag ${c}`; tag.textContent = e.target.value ? c : '';
      };
      $('.x', r).onclick = () => { d.materials.splice(k, 1); renderMats(); };
    });
  };
  const updateSum = () => {
    const s = sum(d.materials.map(m => Number(m.pct) || 0));
    $('#matsum').textContent = d.materials.length ? `(${s}%)` : '';
    $('#matsum').classList.toggle('warn', d.materials.length > 0 && s !== 100);
  };
  const renderPhotos = () => {
    $('#photos').innerHTML = `<div class="thumbs">${d.photos.map((p, k) =>
      `<div class="thumb">${img(p)}<button type="button" class="x" data-k="${k}">×</button>${k ? `<button type="button" class="first" data-k="${k}">★</button>` : ''}</div>`).join('')}</div>`;
    hydratePhotos($('#photos'));
    $$('#photos .x').forEach(b => b.onclick = () => { d.photos.splice(+b.dataset.k, 1); renderPhotos(); });
    $$('#photos .first').forEach(b => b.onclick = () => { const [p] = d.photos.splice(+b.dataset.k, 1); d.photos.unshift(p); renderPhotos(); });
  };
  renderSub(); renderMats(); renderPhotos();

  $$('[data-f]').forEach(el => {
    const f = el.dataset.f;
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, () => {
      d[f] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? num(el.value) : el.value || (el.type === 'date' ? null : '');
      if (f === 'category') { d.subcategory = ''; renderSub(); }
    });
  });
  $$('[data-chips]').forEach(box => box.onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const arr = d[box.dataset.chips], v = b.dataset.val;
    const k = arr.indexOf(v);
    k >= 0 ? arr.splice(k, 1) : arr.push(v);
    b.classList.toggle('on', k < 0);
  });
  $('#addmat').onclick = () => { d.materials.push({ fibre: '', pct: '' }); renderMats(); $$('.matrow .pct').pop().focus(); };
  $('#addphoto').onchange = async e => {
    const lbl = e.target.parentElement; lbl.classList.add('busy');
    for (const file of e.target.files) d.photos.push(await savePhoto(file));
    lbl.classList.remove('busy'); e.target.value = ''; renderPhotos();
  };
  const save = async () => {
    if (!d.name.trim()) { alert('Name is required.'); $('[data-f="name"]').focus(); return; }
    d.materials = d.materials.filter(m => m.fibre && Number(m.pct) > 0).map(m => ({ fibre: m.fibre.trim(), pct: Number(m.pct) }));
    const s = sum(d.materials.map(m => m.pct));
    if (d.materials.length && s !== 100 && !confirm(`Material adds up to ${s}%, not 100%. Save anyway?`)) return;
    if (!d.dateArchived) d.archiveReason = '';
    await DB.put('items', d);
    const k = S.items.findIndex(i => i.id === d.id);
    k >= 0 ? (S.items[k] = d) : S.items.push(d);
    location.hash = `#/item/${d.id}`;
  };
  $('#save').onclick = save; $('#save2').onclick = save;
}

// ---------- calendar ----------
function outfitCover(o) {
  if (o.photo) return o.photo;
  const its = o.itemIds.map(byId).filter(i => i && i.photos?.length).sort(catSort);
  return its[0]?.photos[0] || null;
}
const catSort = (a, b) => CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category);

function viewCalendar() {
  if (!S.calMonth) S.calMonth = today().slice(0, 7);
  const [y, m] = S.calMonth.split('-').map(Number);
  const startDow = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(y, m, 0).getDate();
  const t = today();
  const byDate = new Map();
  S.outfits.forEach(o => { if (!byDate.has(o.date)) byDate.set(o.date, []); byDate.get(o.date).push(o); });
  const monthName = new Date(y, m - 1, 15).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const shift = n => { const d = new Date(y, m - 1 + n, 15); S.calMonth = isoDate(d).slice(0, 7); route(); };

  let cells = '';
  for (let k = 0; k < startDow; k++) cells += `<div class="day blank"></div>`;
  for (let dd = 1; dd <= days; dd++) {
    const date = `${S.calMonth}-${String(dd).padStart(2, '0')}`;
    const os = byDate.get(date) || [];
    const cover = os.length ? outfitCover(os[0]) : null;
    cells += `<a class="day ${date === t ? 'today' : ''} ${date > t ? 'future' : ''}" href="#/day/${date}">
      <span class="dnum">${dd}</span>${os.length ? (cover ? img(cover) : `<span class="dot"></span>`) : ''}${os.length > 1 ? `<span class="more">${os.length}</span>` : ''}</a>`;
  }
  const upcoming = S.outfits.filter(o => o.date > t).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10);

  setHeader('Calendar', `<a class="btn primary" href="#/outfit/${t}/new">+ Today</a>`);
  view(`
    <div class="calnav"><button class="btn" id="prev">‹</button><b>${monthName}</b><button class="btn" id="next">›</button></div>
    <div class="cal">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<div class="dow">${d}</div>`).join('')}${cells}</div>
    ${S.calMonth !== t.slice(0, 7) ? `<button class="btn block" id="gotoday">Back to this month</button>` : ''}
    ${upcoming.length ? `<h3>Planned</h3><div class="datelist">${upcoming.map(o => `<a href="#/day/${o.date}">${fmtDate(o.date)} · ${o.itemIds.length} items</a>`).join('')}</div>` : ''}`);
  $('#prev').onclick = () => shift(-1);
  $('#next').onclick = () => shift(1);
  if ($('#gotoday')) $('#gotoday').onclick = () => { S.calMonth = t.slice(0, 7); route(); };
}

function collage(o) {
  const its = o.itemIds.map(byId).filter(Boolean).sort(catSort);
  return `<div class="collage n${Math.min(its.length, 6)}">${its.map(i =>
    `<a href="#/item/${i.id}" class="c-item">${img(i.photos?.[0])}<span>${esc(i.name)}</span></a>`).join('') || '<p class="muted">No items.</p>'}</div>`;
}
function viewDay(date) {
  const os = S.outfits.filter(o => o.date === date);
  const label = new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  S.calMonth = date.slice(0, 7);
  setHeader(date > today() ? 'Planned' : 'Outfit', `<a class="btn primary" href="#/outfit/${date}/new">+ Outfit</a>`);
  view(`
    <div class="calnav"><a class="btn" href="#/day/${addDays(date, -1)}">‹</a><b>${label}</b><a class="btn" href="#/day/${addDays(date, 1)}">›</a></div>
    ${os.map((o, k) => `
      <section class="outfit">
        ${o.photo ? `<div class="seg"><button class="on" data-show="flat" data-o="${k}">Flat lay</button><button data-show="photo" data-o="${k}">Photo</button></div>` : ''}
        <div class="o-flat" data-o="${k}">${collage(o)}</div>
        ${o.photo ? `<div class="o-photo" data-o="${k}" hidden>${img(o.photo, 'full', 'selfie')}</div>` : ''}
        ${o.notes ? `<p>${esc(o.notes)}</p>` : ''}
        <div class="actions"><a class="btn" href="#/outfit/${date}/${o.id}">Edit</a><button class="btn danger" data-del="${o.id}">Delete</button></div>
      </section>`).join('') || `<p class="empty">Nothing logged for this day.</p>`}
    <a class="btn block" href="#/calendar">Month view</a>`);
  $$('.seg button').forEach(b => b.onclick = () => {
    const k = b.dataset.o;
    $$(`.seg button[data-o="${k}"]`).forEach(x => x.classList.toggle('on', x === b));
    $(`.o-flat[data-o="${k}"]`).hidden = b.dataset.show !== 'flat';
    $(`.o-photo[data-o="${k}"]`).hidden = b.dataset.show !== 'photo';
  });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this outfit?')) return;
    await DB.del('outfits', b.dataset.del);
    S.outfits = S.outfits.filter(o => o.id !== b.dataset.del);
    await cleanupPhotos();
    route();
  });
}

function viewOutfitEdit(date, id) {
  const existing = id !== 'new' ? S.outfits.find(o => o.id === id) : null;
  const d = existing ? structuredClone(existing) : { id: uid(), date, itemIds: [], photo: null, notes: '' };
  const pf = { cat: 'all', q: '' };

  setHeader(existing ? 'Edit outfit' : 'New outfit', `<button class="btn primary" id="save">Save</button>`);
  view(`
    <label>Date<input type="date" id="odate" value="${esc(d.date)}"></label>
    <h3>Selected <span id="selcount" class="muted"></span></h3>
    <div id="selected" class="thumbs"></div>
    <fieldset><legend>Photo / selfie (optional)</legend>
      <div id="ophoto"></div>
      <label class="btn file">${d.photo ? 'Replace photo' : '+ Add photo'}<input type="file" accept="image/*" id="addphoto" hidden></label>
    </fieldset>
    <label>Notes<textarea id="onotes" rows="2">${esc(d.notes)}</textarea></label>
    <h3>Pick items</h3>
    <input type="search" id="pq" placeholder="Search…">
    <div class="chips" id="pcats">${['all', ...Object.keys(S.settings.categories)].map(c => `<button class="chip ${c === 'all' ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div id="picker" class="grid small"></div>`);

  const renderSelected = () => {
    const its = d.itemIds.map(byId).filter(Boolean).sort(catSort);
    $('#selcount').textContent = `(${its.length})`;
    $('#selected').innerHTML = its.map(i => `<div class="thumb" data-rm="${i.id}">${img(i.photos?.[0])}<span>${esc(i.name)}</span></div>`).join('') || '<span class="muted">Tap items below.</span>';
    hydratePhotos($('#selected'));
    $$('#selected [data-rm]').forEach(el => el.onclick = () => { d.itemIds = d.itemIds.filter(x => x !== el.dataset.rm); renderSelected(); renderPicker(); });
  };
  const renderPicker = () => {
    let list = S.items.filter(i => isActive(i) || d.itemIds.includes(i.id));
    if (pf.cat !== 'all') list = list.filter(i => i.category === pf.cat);
    if (pf.q) { const q = pf.q.toLowerCase(); list = list.filter(i => [i.name, i.brand, i.subcategory, ...(i.colors || [])].join(' ').toLowerCase().includes(q)); }
    list.sort((a, b) => catSort(a, b) || (a.name || '').localeCompare(b.name || ''));
    $('#picker').innerHTML = list.map(i => `<button type="button" class="card pick ${d.itemIds.includes(i.id) ? 'on' : ''}" data-id="${i.id}">
      ${img(i.photos?.[0])}<div class="card-t"><b>${esc(i.name)}</b></div></button>`).join('') || '<p class="empty">No items.</p>';
    hydratePhotos($('#picker'));
    $$('#picker .pick').forEach(b => b.onclick = () => {
      const k = d.itemIds.indexOf(b.dataset.id);
      k >= 0 ? d.itemIds.splice(k, 1) : d.itemIds.push(b.dataset.id);
      b.classList.toggle('on', k < 0);
      renderSelected();
    });
  };
  const renderPhoto = () => {
    $('#ophoto').innerHTML = d.photo ? `<div class="thumb big">${img(d.photo, 'full')}<button type="button" class="x">×</button></div>` : '';
    hydratePhotos($('#ophoto'));
    if (d.photo) $('#ophoto .x').onclick = () => { d.photo = null; renderPhoto(); };
  };
  renderSelected(); renderPicker(); renderPhoto();

  $('#pq').oninput = e => { pf.q = e.target.value; renderPicker(); };
  $$('#pcats .chip').forEach(b => b.onclick = () => { pf.cat = b.dataset.cat; $$('#pcats .chip').forEach(x => x.classList.toggle('on', x === b)); renderPicker(); });
  $('#addphoto').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.parentElement.classList.add('busy');
    d.photo = await savePhoto(f);
    e.target.parentElement.classList.remove('busy');
    renderPhoto();
  };
  $('#save').onclick = async () => {
    d.date = $('#odate').value || date;
    d.notes = $('#onotes').value;
    if (!d.itemIds.length && !d.photo) { alert('Pick at least one item or add a photo.'); return; }
    await DB.put('outfits', d);
    const k = S.outfits.findIndex(o => o.id === d.id);
    k >= 0 ? (S.outfits[k] = d) : S.outfits.push(d);
    location.hash = `#/day/${d.date}`;
  };
}

// ---------- stats ----------
function bars(rows, fmt = v => v, max) {
  max = max ?? Math.max(1, ...rows.map(r => r[1]));
  return `<div class="bars">${rows.map(([k, v, cls = '']) => `<div class="bar-row"><span class="bar-k">${esc(k)}</span>
    <span class="bar"><i class="${cls}" style="width:${Math.max(0, v) / max * 100}%"></i></span><span class="bar-v">${fmt(v)}</span></div>`).join('')}</div>`;
}
function stack(shares) {
  const total = sum(Object.values(shares)) || 1;
  return `<div class="stack">${Object.entries(shares).filter(([, v]) => v > 0).map(([k, v]) =>
    `<i class="${k}" style="width:${v / total * 100}%" title="${k}"></i>`).join('')}</div>
    <div class="legend">${Object.entries(shares).filter(([, v]) => v > 0).map(([k, v]) => `<span><i class="${k}"></i>${k} ${pct(v / total * 100)}</span>`).join('')}</div>`;
}
const itemLink = (i, extra) => `<a href="#/item/${i.id}">${esc(i.name)}</a>${extra ? ` <span class="muted">${extra}</span>` : ''}`;
const listOf = (arr, fn, empty = 'None.') => arr.length ? `<ol class="slist">${arr.map(x => `<li>${fn(x)}</li>`).join('')}</ol>` : `<p class="muted">${empty}</p>`;

function viewStats() {
  const t = today(), w = wearStats();
  const active = S.items.filter(isActive), archived = S.items.filter(i => !isActive(i));
  const cats = Object.keys(S.settings.categories);
  setHeader('Stats');
  if (!S.items.length) return view(`<p class="empty">Add some items first.</p>`);

  // plastic
  const withMat = active.filter(hasMaterials);
  const avgPlastic = mean(withMat.map(plasticOf));
  const avgShares = { natural: 0, artificial: 0, synthetic: 0, unknown: 0 };
  withMat.forEach(i => { const s = classShares(i); for (const k in s) avgShares[k] += s[k] / withMat.length; });
  const fibreTotals = {};
  withMat.forEach(i => i.materials.forEach(m => { const f = m.fibre.toLowerCase(); fibreTotals[f] = (fibreTotals[f] || 0) + m.pct / withMat.length; }));
  const year = addDays(t, -365);
  const wornLastYear = S.outfits.filter(o => o.date <= t && o.date > year).flatMap(o => o.itemIds).map(byId).filter(i => i && hasMaterials(i));
  const wornPlastic = mean(wornLastYear.map(plasticOf));
  const plasticByCat = cats.map(c => [c, mean(withMat.filter(i => i.category === c).map(plasticOf))]).filter(r => r[1] != null);
  const mostPlastic = [...withMat].sort((a, b) => plasticOf(b) - plasticOf(a)).filter(i => plasticOf(i) > 0).slice(0, 10);

  // usage
  const cutoff = monthsAgo(S.settings.notWornMonths);
  const notWorn = active.filter(i => { const s = w(i.id); return s.last ? s.last < cutoff : (!i.dateAcquired || i.dateAcquired < cutoff); })
    .sort((a, b) => (w(a.id).last || '').localeCompare(w(b.id).last || ''));
  const neverWorn = active.filter(i => !w(i.id).count);
  const most = [...active].sort((a, b) => w(b.id).count - w(a.id).count).filter(i => w(i.id).count).slice(0, 10);
  const pastOutfits = S.outfits.filter(o => o.date <= t);
  const d90 = addDays(t, -90);
  const worn90 = new Set(pastOutfits.filter(o => o.date > d90).flatMap(o => o.itemIds));
  const share90 = active.length ? active.filter(i => worn90.has(i.id)).length / active.length * 100 : null;
  const wearsByCat = cats.map(c => [c, sum(active.filter(i => i.category === c).map(i => w(i.id).count))]);

  // investment
  const priced = S.items.filter(i => i.price != null);
  const totalSpent = sum(priced.map(i => i.price));
  const activeValue = sum(active.map(i => i.price));
  const byYear = {};
  priced.forEach(i => { const y = (i.dateAcquired || '????').slice(0, 4); byYear[y] = (byYear[y] || 0) + i.price; });
  const spendByCat = cats.map(c => [c, sum(active.filter(i => i.category === c).map(i => i.price))]);
  const cpw = active.filter(i => i.price > 0).map(i => ({ i, c: i.price / Math.max(1, w(i.id).count), n: w(i.id).count }));
  const bestCpw = cpw.filter(x => x.n).sort((a, b) => a.c - b.c).slice(0, 10);
  const worstCpw = [...cpw].sort((a, b) => b.c - a.c).slice(0, 10);
  const sources = S.settings.sources.map(s => [s, active.filter(i => i.source === s).length]);
  const secondhand = active.filter(i => i.secondhand).length;
  const reasons = {};
  archived.forEach(i => { const r = i.archiveReason || 'unspecified'; reasons[r] = (reasons[r] || 0) + 1; });
  const lifetimes = archived.filter(i => i.dateAcquired && i.dateArchived).map(i => (new Date(i.dateArchived) - new Date(i.dateAcquired)) / 864e5 / 365);

  view(`
    <div class="kpis">
      <div><b>${active.length}</b><span>items</span></div>
      <div><b>${money(activeValue)}</b><span>wardrobe value</span></div>
      <div><b>${pct(avgPlastic)}</b><span>plastic</span></div>
      <div><b>${pct(share90)}</b><span>worn in 90 days</span></div>
    </div>

    <section class="stat"><h2>Plastic & composition</h2>
      <p>Average plastic (synthetic) content per item: <b>${pct(avgPlastic)}</b>.
      Plastic content of what you actually wore in the last 12 months: <b>${pct(wornPlastic)}</b>.</p>
      <p>${withMat.filter(i => plasticOf(i) === 0).length} plastic-free · ${withMat.filter(i => plasticOf(i) > 0 && plasticOf(i) < 100).length} partly plastic · ${withMat.filter(i => plasticOf(i) >= 100).length} fully plastic
      ${active.length - withMat.length ? `<br><span class="muted">${active.length - withMat.length} items have no material data and are left out.</span>` : ''}</p>
      <h3>Fibre classes (average share)</h3>${stack(avgShares)}
      <h3>Plastic by category</h3>${bars(plasticByCat, pct, 100)}
      <h3>Fibres (average share across wardrobe)</h3>
      ${bars(Object.entries(fibreTotals).sort((a, b) => b[1] - a[1]).map(([f, v]) => [f, v, fibreClass(f)]), pct)}
      <h3>Most plastic items</h3>${listOf(mostPlastic, i => itemLink(i, pct(plasticOf(i))))}
    </section>

    <section class="stat"><h2>Usage</h2>
      <p>${pastOutfits.length} outfits logged · ${pastOutfits.filter(o => o.date > addDays(t, -30)).length} in the last 30 days.
      ${neverWorn.length} active items never worn.</p>
      <h3>Wears by category</h3>${bars(wearsByCat)}
      <h3>Most worn</h3>${listOf(most, i => itemLink(i, `${w(i.id).count}×`))}
      <h3>Not worn in ${S.settings.notWornMonths} months (${notWorn.length})</h3>
      ${listOf(notWorn, i => itemLink(i, w(i.id).last ? `last ${fmtDate(w(i.id).last)}` : 'never'))}
    </section>

    <section class="stat"><h2>Investment</h2>
      <p>Spent overall: <b>${money(totalSpent)}</b> on ${priced.length} priced items (avg ${money(mean(priced.map(i => i.price)))}).
      Active wardrobe: <b>${money(activeValue)}</b>.</p>
      <h3>Spend per year</h3>${bars(Object.entries(byYear).sort(), money)}
      <h3>Active value by category</h3>${bars(spendByCat, money)}
      <h3>Best cost per wear</h3>${listOf(bestCpw, x => itemLink(x.i, `${money(x.c)} (${x.n}×)`))}
      <h3>Worst cost per wear</h3>${listOf(worstCpw, x => itemLink(x.i, `${money(x.c)} (${x.n}×)`))}
    </section>

    <section class="stat"><h2>Sources</h2>
      ${bars(sources)}
      <p>Secondhand: <b>${secondhand}</b> of ${active.length} (${pct(active.length ? secondhand / active.length * 100 : null)}).</p>
    </section>

    <section class="stat"><h2>Archived</h2>
      <p>${archived.length} items archived${lifetimes.length ? `, kept ${Math.round(mean(lifetimes) * 10) / 10} years on average` : ''}${archived.length ? `, worn ${Math.round(mean(archived.map(i => w(i.id).count)) * 10) / 10}× on average` : ''}.</p>
      ${archived.length ? bars(Object.entries(reasons)) : ''}
    </section>`);
}

// ---------- settings / backup ----------
async function exportBackup() {
  const enc = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
  const photos = [];
  for (const p of await DB.all('photos')) photos.push({ id: p.id, full: await enc(p.full), thumb: await enc(p.thumb) });
  const data = { app: 'wardrobe', version: 1, exportedAt: new Date().toISOString(), settings: S.settings, items: S.items, outfits: S.outfits, photos };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `wardrobe-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  S.lastBackup = today();
  await setMeta('lastBackup', S.lastBackup);
}
async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'wardrobe') throw new Error('Not a wardrobe backup file.');
  if (!confirm(`Replace everything on this phone with the backup from ${fmtDate(data.exportedAt.slice(0, 10))}?\n(${data.items.length} items, ${data.outfits.length} outfits)`)) return;
  for (const s of ['items', 'outfits', 'photos']) await DB.clear(s);
  for (const p of data.photos) await DB.put('photos', { id: p.id, full: await (await fetch(p.full)).blob(), thumb: await (await fetch(p.thumb)).blob() });
  for (const i of data.items) await DB.put('items', i);
  for (const o of data.outfits) await DB.put('outfits', o);
  if (data.settings) await setMeta('settings', data.settings);
  location.hash = '#/items';
  location.reload();
}
const listToText = obj => Object.entries(obj).map(([k, v]) => `${k}: ${v.join(', ')}`).join('\n');
const textToList = txt => Object.fromEntries(txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const [k, ...rest] = l.split(':');
  return [k.trim(), rest.join(':').split(',').map(s => s.trim()).filter(Boolean)];
}));
const csv = a => a.join(', ');
const fromCsv = s => s.split(/[,\n]/).map(x => x.trim()).filter(Boolean);

async function viewSettings() {
  const st = S.settings;
  const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  setHeader('Settings');
  view(`
    <section class="stat"><h2>Backup</h2>
      <p>Last backup: <b>${S.lastBackup ? fmtDate(S.lastBackup) : 'never'}</b>.
      Your data lives only on this phone. Export a backup file and upload it to Google Drive.</p>
      <button class="btn primary block" id="export">Export backup file</button>
      <label class="btn block file">Restore from backup file…<input type="file" accept="application/json,.json" id="import" hidden></label>
      <p class="muted">${est ? `Using ${(est.usage / 1048576).toFixed(1)} MB. ` : ''}${persisted === null ? '' : persisted ? 'Storage is protected from automatic clean-up.' : 'Storage is <b>not</b> protected from clean-up by the browser — install the app to your home screen and keep regular backups.'}</p>
    </section>
    <section class="stat"><h2>General</h2>
      <div class="two">
        <label>Currency<input id="currency" value="${esc(st.currency)}" maxlength="3"></label>
        <label>Backup reminder (days)<input id="remind" type="number" min="1" value="${st.backupReminderDays}"></label>
      </div>
      <label>“Not worn” threshold (months)<input id="notworn" type="number" min="1" value="${st.notWornMonths}"></label>
    </section>
    <section class="stat"><h2>Lists</h2>
      <label>Categories <span class="muted">(category: sub, sub, …)</span><textarea id="l-cats" rows="9">${esc(listToText(st.categories))}</textarea></label>
      <label>Fibres <span class="muted">(only natural / artificial / synthetic; synthetic = plastic)</span><textarea id="l-fibres" rows="5">${esc(listToText(st.fibres))}</textarea></label>
      <label>Structures / weaves<textarea id="l-struct" rows="3">${esc(csv(st.structures))}</textarea></label>
      <label>Colours<textarea id="l-colors" rows="3">${esc(csv(st.colors))}</textarea></label>
      <label>Archive reasons<textarea id="l-reasons" rows="2">${esc(csv(st.archiveReasons))}</textarea></label>
      <button class="btn primary block" id="savelists">Save settings</button>
      <button class="btn block" id="reset">Reset lists to defaults</button>
    </section>`);

  $('#export').onclick = async e => { e.target.disabled = true; e.target.textContent = 'Exporting…'; await exportBackup(); route(); };
  $('#import').onchange = async e => { try { await importBackup(e.target.files[0]); } catch (err) { alert('Restore failed: ' + err.message); } e.target.value = ''; };
  $('#savelists').onclick = async () => {
    const fibres = textToList($('#l-fibres').value);
    const bad = Object.keys(fibres).filter(k => !['natural', 'artificial', 'synthetic'].includes(k));
    if (bad.length) return alert(`Unknown fibre class: ${bad.join(', ')}. Use natural, artificial or synthetic.`);
    Object.assign(st, {
      currency: $('#currency').value.trim().toUpperCase() || 'EUR',
      backupReminderDays: num($('#remind').value) || 14,
      notWornMonths: num($('#notworn').value) || 6,
      categories: textToList($('#l-cats').value),
      fibres: { natural: [], artificial: [], synthetic: [], ...fibres },
      structures: fromCsv($('#l-struct').value),
      colors: fromCsv($('#l-colors').value),
      archiveReasons: fromCsv($('#l-reasons').value),
    });
    try { money(1); } catch { st.currency = 'EUR'; alert('Unknown currency code, using EUR.'); }
    await setMeta('settings', st);
    alert('Saved.');
    route();
  };
  $('#reset').onclick = async () => {
    if (!confirm('Reset all lists to the defaults from config.js? Items keep their values.')) return;
    for (const k of ['categories', 'fibres', 'structures', 'colors', 'archiveReasons', 'sources']) st[k] = structuredClone(DEFAULTS[k]);
    await setMeta('settings', st);
    route();
  };
}

// ---------- start ----------
(async () => {
  await DB.open();
  S.items = await DB.all('items');
  S.outfits = await DB.all('outfits');
  S.settings = Object.assign(structuredClone(DEFAULTS), (await DB.get('meta', 'settings'))?.value || {});
  S.lastBackup = (await DB.get('meta', 'lastBackup'))?.value || null;
  if (navigator.storage?.persist) navigator.storage.persist();
  cleanupPhotos();
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
