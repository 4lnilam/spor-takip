'use strict';

/* ---------- Veri ---------- */
const KEY = 'spor-takip.v1';
// Hazır hareketlerin adını değiştirme: kimlikleri addan üretiliyor. Bölgesini değiştirmek serbest.
const DEFAULTS = {
  'Göğüs': ['Bench Press', 'Incline Bench Press', 'Dumbbell Press', 'Incline Dumbbell Press', 'Cable Fly', 'Pec Deck', 'Şınav', 'Dips'],
  'Sırt': ['Deadlift', 'Barbell Row', 'Lat Pulldown', 'Seated Cable Row', 'Dumbbell Row', 'T-Bar Row', 'Barfiks'],
  'Omuz': ['Overhead Press', 'Dumbbell Shoulder Press', 'Lateral Raise', 'Face Pull', 'Rear Delt Fly', 'Shrug'],
  'Biceps': ['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Preacher Curl', 'Cable Curl'],
  'Triceps': ['Triceps Pushdown', 'Skull Crusher', 'Overhead Triceps Extension', 'Close Grip Bench Press'],
  'Ön kol': ['Wrist Curl', 'Reverse Curl'],
  'Ön bacak': ['Squat', 'Leg Press', 'Leg Extension', 'Lunge', 'Bulgarian Split Squat'],
  'Arka bacak': ['Romanian Deadlift', 'Leg Curl'],
  'Kalça': ['Hip Thrust', 'Hip Abduction'],
  'Baldır': ['Calf Raise', 'Seated Calf Raise'],
  'Karın': ['Mekik', 'Cable Crunch', 'Leg Raise', 'Russian Twist'],
};
const REGIONS = [...Object.keys(DEFAULTS), 'Diğer'];
const NOTE_MAX = 2000;
const uid = () => crypto.randomUUID();

const builtIns = () => Object.entries(DEFAULTS).flatMap(([group, names]) =>
  names.map(name => ({ id: 'd-' + name.toLowerCase().replace(/\s+/g, '-'), name, group })));
const freshState = () => ({ v: 1, exercises: builtIns(), workouts: [], active: null, settings: { rest: 90 } });

/** Yedek dosyası ya da kayıtlı veri: yapısı bozuksa hata fırlatır, temiz bir kopya döndürür. */
function clean(d) {
  const fail = () => { throw new Error('Geçersiz veri'); };
  const str = x => (typeof x === 'string' && x ? x : fail());
  const num = x => (Number.isFinite(x) && x >= 0 ? x : fail());
  const arr = x => (Array.isArray(x) ? x : fail());
  if (!d || d.v !== 1) fail();
  const note = x => (typeof x === 'string' ? x.slice(0, NOTE_MAX) : '');
  // Hazır hareketler her zaman güncel listeden gelir, kullanıcının ekledikleri korunur
  const base = builtIns(), baseIds = new Set(base.map(e => e.id));
  const exercises = base.concat(arr(d.exercises).filter(e => !baseIds.has(e.id)).map(e => ({
    id: str(e.id), name: str(e.name), group: REGIONS.includes(e.group) ? e.group : 'Diğer',
  })));
  const ids = new Set(exercises.map(e => e.id));
  const exId = x => (ids.has(x) ? x : fail());
  const workouts = arr(d.workouts).map(w => ({
    id: str(w.id), start: num(w.start), end: num(w.end), note: note(w.note),
    items: arr(w.items).map(i => ({ ex: exId(i.ex), sets: arr(i.sets).map(s => ({ w: num(s.w), r: num(s.r) })) })),
  })).sort((a, b) => b.start - a.start);
  const active = d.active ? {
    id: str(d.active.id), start: num(d.active.start), note: note(d.active.note),
    items: arr(d.active.items).map(i => ({
      ex: exId(i.ex), sets: arr(i.sets).map(s => ({ w: String(s.w ?? ''), r: String(s.r ?? ''), done: !!s.done })),
    })),
  } : null;
  const rest = Number(d.settings?.rest);
  return { v: 1, exercises, workouts, active, settings: { rest: rest >= 0 && rest <= 600 ? rest : 90 } };
}

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return freshState();
  try { return clean(JSON.parse(raw)); }
  catch {
    localStorage.setItem(KEY + '.bozuk', raw); // üstüne yazmadan önce sakla
    setTimeout(() => alert('Kayıtlar okunamadı. Bozuk verinin bir kopyası saklandı.'), 0);
    return freshState();
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { alert('Kaydedilemedi! Telefonun depolama alanı dolu olabilir. Ayarlar bölümünden yedek al.'); return false; }
}

let state = load();
let tab = 'workout';
let progressEx = null;
let restEnd = Number(localStorage.getItem(KEY + '.rest')) || 0;

/* ---------- Yardımcılar ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const lower = s => s.toLocaleLowerCase('tr').trim();
const fmt = n => n.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
const date = (t, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(t).toLocaleDateString('tr-TR', o);
const exercise = id => state.exercises.find(e => e.id === id);
const exName = id => exercise(id)?.name ?? '?';
const regionsOf = w => REGIONS.filter(g => w.items.some(i => exercise(i.ex)?.group === g));
const noteField = (text, attrs) => `<textarea ${attrs} maxlength="${NOTE_MAX}" rows="3" placeholder="Nasıl geçti? Uyku, ağrı, form, bir sonraki hedef…">${esc(text)}</textarea>`;
const setText = s => (s.w ? `${fmt(s.w)} kg × ${s.r}` : `${s.r} tekrar`);
const parseWeight = s => { const t = s.trim().replace(',', '.'); return /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Number(t) : null; };
const parseReps = s => (/^[1-9]\d{0,3}$/.test(s.trim()) ? Number(s) : null);
const oneRM = s => (s.r === 1 ? s.w : s.w * (1 + s.r / 30)); // Epley

/** Bir hareketin geçmişi, yeniden eskiye. */
function sessions(ex) {
  const out = [];
  for (const w of state.workouts) {
    const sets = w.items.filter(i => i.ex === ex).flatMap(i => i.sets);
    if (sets.length) out.push({ t: w.start, sets });
  }
  return out;
}

/** Boş bırakılan alanlar için öneri: geçen seferki aynı set, yoksa bir önceki set. */
function hint(item, i) {
  const last = sessions(item.ex)[0]?.sets;
  if (last?.[i]) return { w: fmtInput(last[i].w), r: String(last[i].r) };
  if (i > 0) {
    const p = item.sets[i - 1], h = hint(item, i - 1);
    return { w: p.w || h.w, r: p.r || h.r };
  }
  return { w: '', r: '' };
}
const fmtInput = n => String(n).replace('.', ',');

let toastTimer;
function toast(msg) {
  $('#toast').textContent = msg;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 2600);
}

/* ---------- Ekranlar ---------- */
const views = {
  workout() {
    const a = state.active;
    if (!a) {
      const last = state.workouts[0];
      return `<h1>Antrenman</h1>
        <button class="primary wide big" data-act="start">Antrenmana başla</button>
        ${last ? `<h2 class="section">Son antrenman</h2>${workoutCard(last, true)}`
          : '<p class="muted" style="margin-top:20px">Başla, hareketini ekle, her setten sonra ağırlığı ve tekrarı yazıp ✓ işaretine dokun.</p>'}`;
    }
    return `<h1>Antrenman</h1>
      ${a.items.map((item, i) => {
        const last = sessions(item.ex)[0];
        return `<section class="card exercise">
          <div class="row"><div><span class="region">${esc(exercise(item.ex).group)}</span><h2>${esc(exName(item.ex))}</h2></div><button class="ghost" data-act="item-del" data-i="${i}">Kaldır</button></div>
          <small>${last ? `Geçen sefer (${date(last.t, { day: 'numeric', month: 'short' })}): ${last.sets.map(setText).join(', ')}` : 'İlk kez yapıyorsun'}</small>
          <div class="set head"><span></span><span>kg</span><span>Tekrar</span><span></span></div>
          ${item.sets.map((s, j) => {
            const h = hint(item, j), at = `data-i="${i}" data-j="${j}" ${s.done ? 'disabled' : ''}`;
            return `<div class="set ${s.done ? 'done' : ''}"><span>${j + 1}</span>
              <input inputmode="decimal" data-f="w" ${at} value="${esc(s.w)}" placeholder="${esc(h.w)}" aria-label="${j + 1}. set ağırlık" autocomplete="off">
              <input inputmode="numeric" data-f="r" ${at} value="${esc(s.r)}" placeholder="${esc(h.r)}" aria-label="${j + 1}. set tekrar" autocomplete="off">
              <button class="tick" data-act="tick" data-i="${i}" data-j="${j}" aria-pressed="${s.done}" aria-label="${j + 1}. seti tamamla">✓</button></div>`;
          }).join('')}
          <div class="row" style="margin-top:10px"><button data-act="set-add" data-i="${i}">Set ekle</button>
          ${item.sets.length > 1 ? `<button class="ghost" data-act="set-del" data-i="${i}">Son seti sil</button>` : ''}</div>
        </section>`;
      }).join('')}
      <button class="wide ${a.items.length ? '' : 'primary'}" data-act="picker">Hareket ekle</button>
      <section class="card" style="margin-top:12px"><label for="note"><h2>Antrenman notu</h2></label>${noteField(a.note, 'id="note" data-note="active"')}</section>
      ${a.items.length ? '<button class="wide primary" data-act="finish">Antrenmanı bitir</button>' : ''}
      <button class="wide ghost" data-act="cancel">Antrenmanı iptal et</button>`;
  },

  history() {
    return `<h1>Geçmiş</h1>${state.workouts.map(w => workoutCard(w)).join('') || '<p class="muted">Bitirdiğin antrenmanlar burada görünecek.</p>'}`;
  },

  progress() {
    const used = state.exercises.filter(e => sessions(e.id).length).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    if (!used.length) return '<h1>Gelişim</h1><p class="muted">İlk antrenmanını bitirince gelişimin burada görünecek.</p>';
    if (!used.some(e => e.id === progressEx)) progressEx = (used.find(e => e.id === state.workouts[0].items[0]?.ex) ?? used[0]).id;
    const list = sessions(progressEx), all = list.flatMap(s => s.sets);
    const weighted = all.some(s => s.w > 0);
    const best = s => Math.max(...s.sets.map(x => (weighted ? x.w : x.r)));
    const unit = weighted ? 'kg' : 'tekrar';
    chartData = list.map(s => ({ t: s.t, y: best(s) })).reverse();
    return `<h1>Gelişim</h1>
      <select id="progress-ex" aria-label="Hareket">${REGIONS.filter(g => used.some(e => e.group === g)).map(g => `<optgroup label="${g}">${used.filter(e => e.group === g).map(e =>
        `<option value="${esc(e.id)}" ${e.id === progressEx ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`).join('')}</select>
      <div class="stats">
        <div class="card"><small>En yüksek</small><strong>${fmt(Math.max(...list.map(best)))} ${unit}</strong></div>
        <div class="card"><small>Tahmini 1 tekrar</small><strong>${weighted ? fmt(Math.round(Math.max(...all.map(oneRM)))) + ' kg' : '–'}</strong></div>
        <div class="card"><small>Antrenman</small><strong>${list.length}</strong></div>
      </div>
      <section class="card"><h2>Antrenmandaki en yüksek ${weighted ? 'ağırlık' : 'tekrar'}</h2>
        <p class="muted" id="readout" data-unit="${unit}"></p>${chart(chartData)}</section>
      <details class="card"><summary>Tüm kayıtlar</summary><table><tr><th>Tarih</th><th>Setler</th></tr>
        ${list.map(s => `<tr><td>${date(s.t, { day: 'numeric', month: 'short', year: '2-digit' })}</td><td>${s.sets.map(setText).join(', ')}</td></tr>`).join('')}</table></details>`;
  },

  settings() {
    return `<h1>Ayarlar</h1>
      <section class="card"><h2>Dinlenme süresi</h2><p class="muted">Set tamamlanınca sayaç kendiliğinden başlar.</p>
        <select id="rest-setting" aria-label="Dinlenme süresi">${[0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map(s =>
          `<option value="${s}" ${s === state.settings.rest ? 'selected' : ''}>${s ? clock(s) : 'Kapalı'}</option>`).join('')}</select></section>
      <section class="card"><h2>Yedek</h2>
        <p class="muted">Kayıtların yalnızca bu telefonda durur. Ara sıra yedek al ve dosyayı Drive gibi başka bir yerde sakla.</p>
        <button class="wide primary" data-act="export">Yedek al</button>
        <button class="wide" data-act="import">Yedekten geri yükle</button></section>`;
  },
};

function workoutCard(w, open = false) {
  const sets = w.items.reduce((n, i) => n + i.sets.length, 0);
  return `<details class="card" ${open ? 'open' : ''}><summary><strong>${date(w.start, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
    <span class="region">${regionsOf(w).join(' · ')}</span>
    <small>${w.items.length} hareket, ${sets} set, ${Math.max(1, Math.round((w.end - w.start) / 60000))} dk</small></summary>
    ${w.items.map(i => `<p><strong>${esc(exName(i.ex))}</strong><br><span class="muted">${i.sets.map(setText).join(', ')}</span></p>`).join('')}
    <label class="note"><small>Not</small>${noteField(w.note, `data-note="${esc(w.id)}"`)}</label>
    <div class="row"><button data-act="repeat" data-id="${esc(w.id)}">Bunu tekrar yap</button>
    <button class="ghost" data-act="workout-del" data-id="${esc(w.id)}">Sil</button></div></details>`;
}

/* ---------- Grafik ---------- */
let chartData = [];
const C = { w: 340, h: 190, l: 40, r: 14, t: 12, b: 26 };
function scales(d) {
  const ys = d.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = Math.max((hi - lo) * 0.15, 2.5), y0 = Math.max(0, lo - pad), y1 = hi + pad;
  const t0 = d[0].t, t1 = d[d.length - 1].t;
  return {
    y0, y1,
    x: t => (t1 === t0 ? (C.l + C.w - C.r) / 2 : C.l + (t - t0) / (t1 - t0) * (C.w - C.l - C.r)),
    y: v => C.h - C.b - (v - y0) / (y1 - y0) * (C.h - C.t - C.b),
  };
}
function chart(d) {
  const s = scales(d), pts = d.map(p => [s.x(p.t), s.y(p.y)]);
  const grid = [0, .5, 1].map(f => s.y0 + f * (s.y1 - s.y0));
  const day = t => date(t, { day: 'numeric', month: 'short' });
  const dots = d.length > 30 ? pts.slice(-1) : pts;
  return `<svg id="chart" viewBox="0 0 ${C.w} ${C.h}" role="img" aria-label="Zamana göre gelişim grafiği">
    ${grid.map(v => `<line x1="${C.l}" x2="${C.w - C.r}" y1="${s.y(v)}" y2="${s.y(v)}" stroke="#2c2225"/><text x="${C.l - 6}" y="${s.y(v) + 4}" text-anchor="end">${v.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</text>`).join('')}
    <line id="cross" y1="${C.t}" y2="${C.h - C.b}" stroke="#b3a5a8"/>
    <polyline points="${pts.map(p => p.join()).join(' ')}" fill="none" stroke="#e5303c" stroke-width="2" stroke-linejoin="round"/>
    ${dots.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#e5303c" stroke="#141012" stroke-width="2"/>`).join('')}
    ${d.length > 1 ? `<text x="${C.l}" y="${C.h - 6}">${day(d[0].t)}</text><text x="${C.w - C.r}" y="${C.h - 6}" text-anchor="end">${day(d[d.length - 1].t)}</text>` : ''}
  </svg>`;
}
function readPoint(i) {
  const p = chartData[i], out = $('#readout');
  if (!p || !out) return;
  out.textContent = `${date(p.t)}: ${fmt(p.y)} ${out.dataset.unit}`;
  const x = scales(chartData).x(p.t);
  $('#cross').setAttribute('x1', x); $('#cross').setAttribute('x2', x);
}
function chartPointer(e) {
  const svg = e.target.closest?.('#chart');
  if (!svg) return;
  const box = svg.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * C.w, s = scales(chartData);
  let best = 0;
  chartData.forEach((p, i) => { if (Math.abs(s.x(p.t) - x) < Math.abs(s.x(chartData[best].t) - x)) best = i; });
  readPoint(best);
}
document.addEventListener('pointermove', chartPointer);
document.addEventListener('pointerdown', chartPointer);

function render() {
  $('#view').innerHTML = views[tab]();
  document.querySelectorAll('nav button').forEach(b =>
    b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (tab === 'progress' && $('#chart')) readPoint(chartData.length - 1);
}

/* ---------- Dinlenme sayacı ---------- */
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
let audio, wakeLock;
function setRest(end) {
  restEnd = end;
  localStorage.setItem(KEY + '.rest', end);
  tickRest();
}
function tickRest() {
  $('#rest').hidden = !restEnd;
  if (!restEnd) return;
  const left = Math.ceil((restEnd - Date.now()) / 1000);
  if (left > 0) { $('#rest-time').textContent = clock(left); return; }
  const late = left < -5; // uygulama arka plandayken bitmiş
  setRest(0);
  if (!late) { navigator.vibrate?.([300, 120, 300]); beep(); toast('Dinlenme bitti, sıradaki set!'); }
}
function beep() {
  if (audio?.state !== 'running') return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = 880; g.gain.value = 0.2;
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + 0.35);
}
async function keepAwake() {
  if (!state.active) { wakeLock?.release().catch(() => {}); wakeLock = null; return; }
  if (document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* pil tasarrufu engelleyebilir */ }
}
setInterval(tickRest, 250);
document.addEventListener('visibilitychange', () => { tickRest(); keepAwake(); });

/* ---------- Hareket seçici ---------- */
let region = null;
/** Bölgenin en son ne zaman çalışıldığı. */
function lastTrained(g) {
  const w = state.workouts.find(x => regionsOf(x).includes(g));
  if (!w) return 'Henüz çalışılmadı';
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(w.start).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'Bugün' : days === 1 ? 'Dün' : `${days} gün önce`;
}
function renderPicker() {
  const q = $('#search').value.trim(), n = lower(q);
  $('#picker-title').textContent = region ?? 'Bölge seç';
  $('#picker-back').hidden = !region;
  $('#search').placeholder = region ? `${region} hareketi ara veya ekle` : 'Tüm hareketlerde ara';
  if (!region && !n) {
    $('#picker-list').innerHTML = `<div class="regions">${REGIONS.map(g => {
      const count = state.exercises.filter(e => e.group === g).length;
      return `<button data-act="region" data-g="${g}"><strong>${g}</strong><small>${count} hareket</small><small>${lastTrained(g)}</small></button>`;
    }).join('')}</div>`;
    return;
  }
  const hits = state.exercises.filter(e => (!region || e.group === region) && lower(e.name).includes(n));
  const same = state.exercises.find(e => lower(e.name) === n);
  let add = '';
  if (n && !same) {
    add = region
      ? `<button class="primary wide" data-act="ex-new" data-g="${region}">“${esc(q)}” hareketini ekle</button>`
      : `<p class="muted">“${esc(q)}” yeni hareketse bölgesini seç:</p><div class="chips">${REGIONS.map(g => `<button data-act="ex-new" data-g="${g}">${g}</button>`).join('')}</div>`;
  } else if (region && same && same.group !== region) add = `<p class="muted">Bu hareket ${same.group} bölgesinde var.</p>`;
  $('#picker-list').innerHTML = REGIONS.filter(g => hits.some(e => e.group === g)).map(g =>
    `${region ? '' : `<h3>${g}</h3>`}${hits.filter(e => e.group === g).map(e =>
      `<button class="pick" data-act="pick" data-id="${esc(e.id)}">${esc(e.name)}</button>`).join('')}`).join('')
    + (hits.length || n ? '' : '<p class="muted">Bu bölgede hareket yok. Eklemek için yukarıya adını yaz.</p>') + add;
}
const newItem = (ex, count) => ({ ex, sets: Array.from({ length: count }, () => ({ w: '', r: '', done: false })) });
function pick(ex) {
  if (state.active.items.some(i => i.ex === ex)) return toast('Bu hareket zaten ekli');
  state.active.items.push(newItem(ex, sessions(ex)[0]?.sets.length || 3));
  save(); $('#picker').close(); render();
  [...$('#view').querySelectorAll('.exercise')].at(-1)?.scrollIntoView({ block: 'center' });
}

/* ---------- Eylemler ---------- */
const actions = {
  start() { state.active = { id: uid(), start: Date.now(), note: '', items: [] }; save(); keepAwake(); render(); },
  picker() { region = null; $('#search').value = ''; renderPicker(); $('#picker').showModal(); $('#picker').scrollTop = 0; },
  'picker-close'() { $('#picker').close(); },
  region(b) { region = b.dataset.g; $('#search').value = ''; renderPicker(); $('#picker').scrollTop = 0; },
  'picker-back'() { region = null; $('#search').value = ''; renderPicker(); },
  pick(b) { pick(b.dataset.id); },
  'ex-new'(b) {
    const e = { id: uid(), name: $('#search').value.trim().slice(0, 60), group: b.dataset.g };
    state.exercises.push(e); pick(e.id);
  },
  'set-add'(b) { state.active.items[b.dataset.i].sets.push({ w: '', r: '', done: false }); save(); render(); },
  'set-del'(b) {
    const sets = state.active.items[b.dataset.i].sets;
    if (sets.at(-1).done && !confirm('Son set tamamlanmış. Yine de silinsin mi?')) return;
    sets.pop(); save(); render();
  },
  'item-del'(b) {
    const item = state.active.items[b.dataset.i];
    if (item.sets.some(s => s.done || s.w || s.r) && !confirm(`${exName(item.ex)} ve girdiğin setler kaldırılsın mı?`)) return;
    state.active.items.splice(b.dataset.i, 1); save(); render();
  },
  tick(b) {
    const item = state.active.items[b.dataset.i], s = item.sets[b.dataset.j];
    if (s.done) { s.done = false; save(); return render(); }
    const h = hint(item, Number(b.dataset.j));
    const w = parseWeight(s.w.trim() || h.w || '0'), r = parseReps(s.r.trim() || h.r);
    if (w === null) return toast('Ağırlık geçersiz, örneğin 62,5 yaz');
    if (r === null) return toast('Tekrar sayısını yaz');
    const old = sessions(item.ex).flatMap(x => x.sets).map(x => x.w);
    const now = state.active.items.filter(i => i.ex === item.ex).flatMap(i => i.sets).filter(x => x.done).map(x => parseWeight(x.w) ?? 0);
    Object.assign(s, { w: fmtInput(w), r: String(r), done: true });
    if (!save()) return;
    if (state.settings.rest) {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      setRest(Date.now() + state.settings.rest * 1000);
    }
    render();
    if (old.length && w > Math.max(...old, ...now)) toast(`Yeni rekor: ${fmt(w)} kg`);
  },
  finish() {
    const a = state.active, sets = a.items.flatMap(i => i.sets);
    if (!sets.some(s => s.done)) return toast('Önce en az bir seti ✓ ile tamamla');
    const lost = sets.filter(s => !s.done && (s.w || s.r)).length;
    if (!confirm(lost ? `${lost} set yazılmış ama ✓ ile tamamlanmamış, kaydedilmeyecek. Bitirilsin mi?` : 'Antrenman bitirilsin mi?')) return;
    const items = a.items.map(i => ({
      ex: i.ex, sets: i.sets.filter(s => s.done).map(s => ({ w: parseWeight(s.w) ?? 0, r: parseReps(s.r) ?? 0 })),
    })).filter(i => i.sets.length);
    state.workouts.unshift({ id: a.id, start: a.start, end: Date.now(), note: a.note.trim(), items });
    state.active = null;
    if (!save()) { state.workouts.shift(); state.active = a; return; }
    setRest(0); keepAwake(); render(); scrollTo(0, 0); toast('Antrenman kaydedildi');
  },
  cancel() {
    if ((state.active.items.length || state.active.note.trim()) && !confirm('Bu antrenman silinsin mi? Girdiğin setler ve not kaydedilmez.')) return;
    state.active = null; save(); setRest(0); keepAwake(); render();
  },
  repeat(b) {
    if (state.active) return toast('Önce devam eden antrenmanı bitir');
    const w = state.workouts.find(x => x.id === b.dataset.id);
    state.active = { id: uid(), start: Date.now(), note: '', items: w.items.map(i => newItem(i.ex, i.sets.length)) };
    tab = 'workout'; save(); keepAwake(); render(); scrollTo(0, 0);
  },
  'workout-del'(b) {
    const w = state.workouts.find(x => x.id === b.dataset.id);
    if (!confirm(`${date(w.start)} antrenmanı kalıcı olarak silinsin mi?`)) return;
    state.workouts = state.workouts.filter(x => x !== w); save(); render();
  },
  'rest-add'(b) { setRest(Math.max(Date.now(), restEnd + b.dataset.n * 1000)); },
  'rest-stop'() { setRest(0); },
  export() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `spor-takip-${new Date().toLocaleDateString('sv')}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Yedek İndirilenler klasörüne kaydediliyor');
  },
  import() { $('#import-file').click(); },
};

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; render(); scrollTo(0, 0); }
  else if (b.dataset.act) actions[b.dataset.act](b);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'search') renderPicker();
  else if (t.dataset.note) {
    const w = t.dataset.note === 'active' ? state.active : state.workouts.find(x => x.id === t.dataset.note);
    w.note = t.value; save();
  }
  else if (t.dataset.f) { state.active.items[t.dataset.i].sets[t.dataset.j][t.dataset.f] = t.value; save(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'progress-ex') { progressEx = t.value; render(); }
  if (t.id === 'rest-setting') { state.settings.rest = Number(t.value); save(); }
  if (t.id === 'import-file' && t.files[0]) {
    const file = t.files[0];
    let data;
    try { data = clean(JSON.parse(await file.text())); }
    catch { data = null; }
    t.value = '';
    if (!data) return alert('Bu dosya geçerli bir Spor Takip yedeği değil. Kayıtların değişmedi.');
    if (!confirm(`Yedekte ${data.workouts.length} antrenman var. Telefondaki ${state.workouts.length} antrenmanın yerine geçsin mi?`)) return;
    const old = state;
    state = data;
    if (!save()) { state = old; return; }
    setRest(0); keepAwake(); render(); toast('Yedek geri yüklendi');
  }
});
// Uygulama iki yerde açıksa birbirinin kaydını ezmesin
addEventListener('storage', e => { if (e.key === KEY) { state = load(); render(); } });

render(); tickRest(); keepAwake();
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
