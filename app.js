'use strict';
/* Ekranlar ve eylemler. Veri yapısı ve hesaplar logic.js içinde. */

const KEY = 'spor-takip.v1';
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
let tab = 'workout', progressTab = 'ex', progressEx = null, metric = null, bodyKey = 'kilo', weekN = 0;
let calMonth = null, calDay = null;
let restEnd = Number(localStorage.getItem(KEY + '.rest')) || 0;

/* ---------- Yardımcılar ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const lower = s => s.toLocaleLowerCase('tr').trim();
const fmt = n => n.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
const LONG = { day: 'numeric', month: 'long', year: 'numeric' }, SHORT = { day: 'numeric', month: 'short' };
const date = (t, o = LONG) => new Date(t).toLocaleDateString('tr-TR', o);
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const minutes = w => Math.max(1, Math.round((w.end - w.start) / 60000));
const exercise = id => state.exercises.find(e => e.id === id);
const exName = id => exercise(id)?.name ?? '?';
const exType = id => exercise(id)?.type ?? 'kg';
const regionsOf = w => REGIONS.filter(g => w.items.some(i => exercise(i.ex)?.group === g));
const workoutVolume = w => sum(w.items.filter(i => exType(i.ex) === 'kg'), i => volume(i.sets));
const options = (list, cur) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const restOptions = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map(s => [s, s ? clock(s) : 'Kapalı']);
const noteField = (text, attrs, hint = 'Nasıl geçti? Uyku, ağrı, form, bir sonraki hedef…') =>
  `<textarea ${attrs} maxlength="${NOTE_MAX}" rows="3" placeholder="${hint}">${esc(text)}</textarea>`;

function setText(s, type) {
  const base = type === 'cardio' ? `${s.w ? fmt(s.w) + ' km, ' : ''}${s.r} dk`
    : type === 'time' ? `${s.r} sn${s.w ? ` (+${fmt(s.w)} kg)` : ''}`
      : s.w ? `${fmt(s.w)} kg × ${s.r}` : `${s.r} tekrar`;
  const extra = [s.t !== 'n' && SET_TYPES[s.t].toLocaleLowerCase('tr'), s.e && `RPE ${fmt(s.e)}`].filter(Boolean);
  return base + (extra.length ? ` (${extra.join(', ')})` : '');
}
/** Art arda aynı olan setleri birleştirir: "4 set 60 kg × 8" */
function setsText(i) {
  const groups = [];
  for (const s of i.sets) {
    const text = setText(s, exType(i.ex)), last = groups.at(-1);
    if (last?.text === text) last.n++; else groups.push({ text, n: 1 });
  }
  return esc(groups.map(g => (g.n > 1 ? `${g.n} set ${g.text}` : g.text)).join(', '));
}

/** Bir hareketin geçmişi, yeniden eskiye. */
function sessions(ex) {
  const out = [];
  for (const w of state.workouts) {
    const sets = w.items.filter(i => i.ex === ex).flatMap(i => i.sets);
    if (sets.length) out.push({ id: w.id, t: w.start, sets });
  }
  return out;
}
/** Açık antrenmandan önceki kayıtlar. */
const prior = ex => sessions(ex).filter(s => s.id !== state.active.id && s.t < state.active.start);

/** Boş alanlar için öneri: geçen seferki aynı sıradaki set, yoksa bir önceki set. Isınmalar ayrı sayılır.
    Bugün ağırlık değiştirildiyse sonraki setlere de yeni ağırlık önerilir. */
function hints(item, last) {
  const old = { w: [], o: [] }, n = { w: 0, o: 0 }, prev = {};
  for (const s of last ?? []) old[s.t === 'w' ? 'w' : 'o'].push({ w: fmtInput(s.w), r: String(s.r) });
  return item.sets.map(s => {
    const c = s.t === 'w' ? 'w' : 'o', p = prev[c], h = { ...(old[c][n[c]++] ?? p ?? { w: '', r: '' }) };
    if (c === 'o' && s.t !== 'd' && p?.changed) h.w = p.w;
    prev[c] = { w: s.w || h.w, r: s.r || h.r, changed: s.t === 'd' ? p?.changed : p?.changed || (!!s.w && s.w !== h.w) };
    if (s.t === 'd' && p) prev[c].w = p.w;
    return h;
  });
}

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  if (el.matches(':popover-open')) el.hidePopover(); // yeniden açınca pencerelerin de üstüne çıkar
  el.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.hidePopover(), 3000);
}
function openSheet(title, html) {
  $('#sheet-title').textContent = title;
  $('#sheet-body').innerHTML = html;
  if (!$('#sheet').open) $('#sheet').showModal();
  $('#sheet').scrollTop = 0;
}
function goto(t) { tab = t; render(); scrollTo(0, 0); }

/* ---------- Antrenman ekranı ---------- */
function daysAgo(t) {
  const d = Math.round((dayStart(Date.now()) - dayStart(t)) / 864e5);
  return d <= 0 ? 'Bugün' : d === 1 ? 'Dün' : `${d} gün önce`;
}
const targetText = i => (i.lo || i.hi ? `${i.lo && i.hi && i.lo !== i.hi ? `${i.lo}-${i.hi}` : i.hi || i.lo}` : '');

function homeView() {
  const now = Date.now(), goal = state.settings.goal;
  const days = daysIn(state.workouts, weekStart(now), weekStart(now, 1)), run = streak(state.workouts, goal, now);
  const unsaved = state.workouts.filter(w => w.end > state.settings.lastBackup).length;
  const last = state.workouts[0];
  return `<h1>Antrenman</h1>
    <section class="card"><div class="row"><div><strong>Bu hafta ${days} / ${goal} gün</strong><br>
      <small>${run ? `${run} haftadır hedefini tutturuyorsun` : 'Haftalık hedefini tutturunca serin başlar'}</small></div>
      <div class="dots" aria-hidden="true">${Array.from({ length: goal }, (_, i) => `<i class="${i < days ? 'on' : ''}"></i>`).join('')}</div></div></section>
    ${unsaved >= 8 ? `<section class="card"><p>Son yedeğinden beri ${unsaved} antrenman yaptın.</p><button class="wide" data-act="export">Yedek al</button></section>` : ''}
    <button class="primary wide big" data-act="start">Boş antrenman başlat</button>
    <h2 class="section">Programlarım</h2>
    ${state.programs.map(p => {
      const used = state.workouts.find(w => w.name === p.name);
      return `<section class="card"><div class="row"><div><h2>${esc(p.name)}</h2><small>${used ? daysAgo(used.start) : 'Henüz yapılmadı'}</small></div>
        <button class="ghost" data-act="program-edit" data-id="${esc(p.id)}">Düzenle</button></div>
        <p class="muted">${esc(p.items.map(i => exName(i.ex)).join(', '))}</p>
        <button class="wide primary" data-act="program-start" data-id="${esc(p.id)}">Başla</button></section>`;
    }).join('') || '<p class="muted">Antrenman günlerini bir kez hazırla, sonra tek dokunuşla başla.</p>'}
    <div class="row"><button class="grow" data-act="program-new">Yeni program</button><button class="grow" data-act="samples">Hazır programlar</button></div>
    ${last ? `<h2 class="section">Son antrenman</h2>${workoutCard(last)}` : ''}`;
}

function activeView() {
  const a = state.active, ed = a.editing, rpe = state.settings.rpe;
  const isOld = state.workouts.some(w => w.id === a.id);
  return `<h1>${ed ? (isOld ? 'Antrenmanı düzenle' : 'Geçmiş antrenman ekle') : esc(a.name || 'Antrenman')}</h1>
    ${ed ? `<section class="card fields"><label>Ad<input data-chg="active-name" value="${esc(a.name)}" maxlength="60" autocomplete="off"></label>
      <label>Başlangıç<input type="datetime-local" data-chg="active-start" value="${localInput(a.start)}" max="${localInput(Date.now())}"></label>
      <label>Süre (dakika)<input inputmode="numeric" data-chg="active-mins" value="${minutes(a)}"></label></section>`
      : `<p class="muted">Süre <span id="elapsed">${clock(Math.floor((Date.now() - a.start) / 1000))}</span></p>`}
    ${a.items.map((item, i) => {
      const e = exercise(item.ex), T = TYPES[e.type], last = ed ? null : prior(item.ex)[0], hs = hints(item, last?.sets);
      const up = ed || e.type !== 'kg' ? null : nextWeight(item, last?.sets), m = state.meta[item.ex];
      let n = 0;
      return `<section class="card exercise"><div class="row"><div><span class="region">${esc(e.group)}</span><h2>${esc(e.name)}</h2></div>
        <button class="ghost" data-act="menu" data-i="${i}" aria-label="${esc(e.name)} seçenekleri">Seçenekler</button></div>
        ${m?.note ? `<p class="pin">${esc(m.note)}</p>` : ''}
        ${targetText(item) ? `<small class="line">Hedef: ${item.target ?? item.sets.length} set, ${targetText(item)} ${T.r.toLocaleLowerCase('tr')}</small>` : ''}
        ${ed ? '' : `<small class="line">${last ? `Geçen sefer (${date(last.t, SHORT)}): ${setsText({ ex: item.ex, sets: last.sets })}` : 'İlk kez yapıyorsun'}</small>`}
        ${up ? `<small class="line up">Geçen sefer hedefi tamamladın, ${fmt(up)} kg dene</small>` : ''}
        <div class="set head ${rpe ? 'rpe' : ''}"><span>Set</span><span>${T.w}</span><span>${T.r}</span>${rpe ? '<span>RPE</span>' : ''}<span></span></div>
        ${item.sets.map((s, j) => {
          const at = `data-i="${i}" data-j="${j}"`, lock = s.done && !ed ? 'disabled' : '';
          const mark = s.t === 'w' ? 'I' : s.t === 'd' ? 'D' : s.t === 'f' ? 'T' : '';
          if (s.t !== 'w') n++;
          return `<div class="set ${rpe ? 'rpe' : ''} ${s.done && !ed ? 'done' : ''}">
            <label class="stype ${mark ? 'marked' : ''}"><span aria-hidden="true">${mark || n}</span><select data-chg="set-type" ${at} aria-label="${j + 1}. set türü">${options([...Object.entries(SET_TYPES), ['x', 'Bu seti sil']], s.t)}</select></label>
            <input inputmode="decimal" data-f="w" ${at} ${lock} value="${esc(s.w)}" placeholder="${esc(hs[j].w)}" aria-label="${j + 1}. set ${T.w}" autocomplete="off">
            <input inputmode="numeric" data-f="r" ${at} ${lock} value="${esc(s.r)}" placeholder="${esc(hs[j].r)}" aria-label="${j + 1}. set ${T.r}" autocomplete="off">
            ${rpe ? `<input inputmode="decimal" data-f="e" ${at} value="${esc(s.e)}" aria-label="${j + 1}. set RPE" autocomplete="off">` : ''}
            ${ed ? '<span></span>' : `<button class="tick" data-act="tick" ${at} aria-pressed="${s.done}" aria-label="${j + 1}. seti tamamla">✓</button>`}</div>`;
        }).join('')}
        <div class="row" style="margin-top:10px"><button data-act="set-add" data-i="${i}">Set ekle</button>
        ${e.type === 'time' && !ed ? `<button data-act="stopwatch" data-i="${i}">Süre tut</button>` : ''}</div></section>
        ${item.ss && a.items[i + 1] ? '<p class="superset">Süperset: ara vermeden sıradaki harekete geç</p>' : ''}`;
    }).join('')}
    <button class="wide ${a.items.length ? '' : 'primary'}" data-act="picker" data-for="workout">Hareket ekle</button>
    <section class="card" style="margin-top:12px"><label for="note"><h2>Antrenman notu</h2></label>${noteField(a.note, 'id="note" data-note="active"')}</section>
    ${a.items.length ? `<button class="wide primary big" data-act="finish">${ed ? 'Kaydet' : 'Antrenmanı bitir'}</button>` : ''}
    <button class="wide ghost" data-act="cancel">${ed ? 'Vazgeç' : 'Antrenmanı iptal et'}</button>`;
}
const localInput = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

function draftView() {
  const d = state.draft, exists = state.programs.some(p => p.id === d.id);
  const num = (i, k, label, v) => `<label>${label}<input inputmode="numeric" data-draft="${k}" data-i="${i}" value="${v || ''}" autocomplete="off"></label>`;
  return `<h1>${exists ? 'Programı düzenle' : 'Yeni program'}</h1>
    <section class="card fields"><label>Program adı<input id="draft-name" data-draft="name" value="${esc(d.name)}" maxlength="60" placeholder="Örneğin: Göğüs ve triceps" autocomplete="off"></label></section>
    ${d.items.map((it, i) => `<section class="card exercise"><div class="row"><div><span class="region">${esc(exercise(it.ex).group)}</span><h2>${esc(exName(it.ex))}</h2></div>
      <button class="ghost" data-act="draft-del" data-i="${i}">Kaldır</button></div>
      <div class="three fields">${num(i, 'sets', 'Set', it.sets)}${num(i, 'lo', `En az ${TYPES[exType(it.ex)].r.toLocaleLowerCase('tr')}`, it.lo)}${num(i, 'hi', `En çok ${TYPES[exType(it.ex)].r.toLocaleLowerCase('tr')}`, it.hi)}</div>
      <div class="row wrap"><button data-act="draft-move" data-i="${i}" data-n="-1" ${i ? '' : 'disabled'}>Yukarı</button><button data-act="draft-move" data-i="${i}" data-n="1" ${d.items[i + 1] ? '' : 'disabled'}>Aşağı</button>
      ${d.items[i + 1] ? `<button data-act="draft-ss" data-i="${i}" aria-pressed="${it.ss}">Süperset</button>` : ''}</div></section>
      ${it.ss && d.items[i + 1] ? '<p class="superset">Süperset: sıradaki hareketle birlikte</p>' : ''}`).join('')}
    <button class="wide ${d.items.length ? '' : 'primary'}" data-act="picker" data-for="draft">Hareket ekle</button>
    <button class="wide primary big" data-act="draft-save">Programı kaydet</button>
    <button class="wide ghost" data-act="draft-cancel">Vazgeç</button>
    ${exists ? '<button class="wide ghost" data-act="draft-remove">Programı sil</button>' : ''}`;
}

/* ---------- Geçmiş ---------- */
function historyView() {
  const list = state.workouts;
  calMonth ??= new Date(list.length ? list[0].start : Date.now()).setDate(1);
  const m = new Date(calMonth), y = m.getFullYear(), mo = m.getMonth();
  const inMonth = list.filter(w => { const d = new Date(w.start); return d.getFullYear() === y && d.getMonth() === mo; });
  const trained = new Set(inMonth.map(w => new Date(w.start).getDate()));
  const shown = calDay ? inMonth.filter(w => new Date(w.start).getDate() === calDay) : inMonth;
  const today = dayStart(Date.now());
  const cells = Array((new Date(y, mo, 1).getDay() + 6) % 7).fill('<span></span>');
  for (let d = 1; d <= new Date(y, mo + 1, 0).getDate(); d++) {
    const cls = `${trained.has(d) ? 'on' : ''} ${new Date(y, mo, d).getTime() === today ? 'today' : ''}`;
    cells.push(trained.has(d) ? `<button class="${cls}" data-act="cal-day" data-d="${d}" aria-pressed="${calDay === d}" aria-label="${d}, antrenman var">${d}</button>` : `<span class="${cls}">${d}</span>`);
  }
  return `<h1>Geçmiş</h1>
    <section class="card"><div class="row"><button class="ghost" data-act="cal-move" data-n="-1" aria-label="Önceki ay">‹</button>
      <h2>${date(calMonth, { month: 'long', year: 'numeric' })}</h2><button class="ghost" data-act="cal-move" data-n="1" aria-label="Sonraki ay">›</button></div>
      <div class="cal">${['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map(d => `<small>${d}</small>`).join('')}${cells.join('')}</div>
      <small>${inMonth.length} antrenman, toplam ${fmt(Math.round(sum(inMonth, workoutVolume)))} kg hacim</small></section>
    <button class="wide" data-act="past-new" style="margin:0 0 12px">Geçmiş antrenman ekle</button>
    ${shown.map(w => workoutCard(w, shown.length === 1)).join('') || `<p class="muted">${list.length ? 'Bu ayda antrenman yok.' : 'Bitirdiğin antrenmanlar burada görünecek.'}</p>`}`;
}
function workoutCard(w, open = false) {
  const vol = workoutVolume(w), sets = sum(w.items, i => i.sets.length);
  return `<details class="card" ${open ? 'open' : ''}><summary><strong>${w.name ? esc(w.name) + ', ' : ''}${date(w.start, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
    <span class="region">${regionsOf(w).join(' · ')}</span>
    <small>${w.items.length} hareket, ${sets} set, ${minutes(w)} dk${vol ? `, ${fmt(Math.round(vol))} kg hacim` : ''}</small></summary>
    ${w.items.map(i => `<p><strong>${esc(exName(i.ex))}</strong><br><span class="muted">${setsText(i)}</span></p>`).join('')}
    <label class="note"><small>Not</small>${noteField(w.note, `data-note="${esc(w.id)}"`)}</label>
    <div class="row wrap"><button data-act="repeat" data-id="${esc(w.id)}">Tekrar yap</button><button data-act="workout-edit" data-id="${esc(w.id)}">Düzenle</button>
    <button data-act="to-program" data-id="${esc(w.id)}">Program yap</button><button class="ghost" data-act="workout-del" data-id="${esc(w.id)}">Sil</button></div></details>`;
}

/* ---------- Gelişim ---------- */
function progressView() {
  const tabs = [['ex', 'Hareketler'], ['region', 'Bölgeler'], ['body', 'Vücut']];
  return `<h1>Gelişim</h1><div class="tabs">${tabs.map(([k, l]) => `<button data-act="progress-tab" data-k="${k}" aria-pressed="${progressTab === k}">${l}</button>`).join('')}</div>
    ${{ ex: exProgress, region: regionProgress, body: bodyProgress }[progressTab]()}`;
}
function exProgress() {
  const done = new Set(state.workouts.flatMap(w => w.items.filter(i => work(i.sets).length).map(i => i.ex)));
  const used = state.exercises.filter(e => done.has(e.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  if (!used.length) return '<p class="muted">İlk antrenmanını bitirince gelişimin burada görünecek.</p>';
  if (!done.has(progressEx)) progressEx = (used.find(e => e.id === state.workouts[0].items[0]?.ex) ?? used[0]).id;
  const type = exType(progressEx), list = sessions(progressEx).filter(s => work(s.sets).length);
  const all = work(list.flatMap(s => s.sets)), weighted = all.some(s => s.w > 0);
  const ms = metricsFor(type, weighted), m = ms.find(x => x.k === metric) ?? ms[0];
  chartData = list.map(s => ({ t: s.t, y: m.f(work(s.sets)) })).filter(p => p.y > 0).reverse();
  const best = {}; // tekrar sayısına göre en yüksek ağırlık
  if (type === 'kg' && weighted) for (const s of list) for (const x of work(s.sets)) if (x.w > 0 && x.w > (best[x.r]?.w ?? 0)) best[x.r] = { w: x.w, t: s.t };
  return `<select data-chg="progress-ex" aria-label="Hareket">${REGIONS.filter(g => used.some(e => e.group === g)).map(g =>
      `<optgroup label="${g}">${options(used.filter(e => e.group === g).map(e => [e.id, e.name]), progressEx)}</optgroup>`).join('')}</select>
    <div class="stats">${ms.slice(0, 2).map(x => `<div class="card"><small>${x.label}</small><strong>${fmt(peak(list, s => x.f(work(s.sets)))) || '–'} ${x.unit === 'tekrar' ? '' : x.unit}</strong></div>`).join('')}
      <div class="card"><small>Antrenman</small><strong>${list.length}</strong></div></div>
    <section class="card"><label><small>Grafikte göster</small><select data-chg="metric">${options(ms.map(x => [x.k, x.label]), m.k)}</select></label>
      ${chartBlock(m.unit)}</section>
    ${Object.keys(best).length ? `<details class="card"><summary><strong>Tekrara göre rekorlar</strong></summary><table><tr><th>Tekrar</th><th>Ağırlık</th><th>Tarih</th></tr>
      ${Object.entries(best).map(([r, b]) => `<tr><td>${r}</td><td>${fmt(b.w)} kg</td><td>${date(b.t, { ...SHORT, year: '2-digit' })}</td></tr>`).join('')}</table></details>` : ''}
    <details class="card"><summary><strong>Tüm kayıtlar</strong></summary><table><tr><th>Tarih</th><th>Setler</th></tr>
      ${list.map(s => `<tr><td>${date(s.t, { ...SHORT, year: '2-digit' })}</td><td>${setsText({ ex: progressEx, sets: s.sets })}</td></tr>`).join('')}</table></details>`;
}
function regionSets(from, to) {
  const out = {};
  for (const w of state.workouts) if (w.start >= from && w.start < to)
    for (const i of w.items) { const g = exercise(i.ex).group; out[g] = (out[g] ?? 0) + work(i.sets).length; }
  return out;
}
const bars = rows => { // [ad, değer, yazı]
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<div class="bars">${rows.map(([l, v, t]) => `<span>${l}</span><div><i style="width:${v / max * 100}%"></i></div><b>${t}</b>`).join('')}</div>`;
};
function regionProgress() {
  const now = Date.now(), from = weekStart(now, weekN), to = weekStart(now, weekN + 1), a = regionSets(from, to), b = regionSets(weekStart(now, weekN - 1), from);
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const s = weekStart(now, i - 7), e = weekStart(now, i - 6);
    const v = sum(state.workouts.filter(w => w.start >= s && w.start < e), workoutVolume);
    return [date(s, SHORT), v, `${fmt(Math.round(v))} kg`];
  });
  return `<section class="card"><div class="row"><button class="ghost" data-act="week-move" data-n="-1" aria-label="Önceki hafta">‹</button>
      <h2>${weekN ? `${date(from, SHORT)} – ${date(to - 1, SHORT)}` : 'Bu hafta'}</h2><button class="ghost" data-act="week-move" data-n="1" ${weekN ? '' : 'disabled'} aria-label="Sonraki hafta">›</button></div>
      <p class="muted">Bölge başına set sayısı. Isınmalar sayılmaz, parantez içi bir önceki hafta.</p>
      ${bars(REGIONS.filter(g => g !== 'Diğer' || a[g] || b[g]).map(g => [g, a[g] ?? 0, `${a[g] ?? 0} (${b[g] ?? 0})`]))}</section>
    <section class="card"><h2>Haftalık hacim</h2><p class="muted">Ağırlık × tekrar toplamı, haftanın başladığı güne göre.</p>${bars(weeks)}</section>`;
}
function bodyProgress() {
  const list = state.body, have = Object.keys(BODY).filter(k => list.some(b => b[k]));
  if (have.length && !have.includes(bodyKey)) bodyKey = have[0];
  chartData = list.filter(b => b[bodyKey]).map(b => ({ t: b.t, y: b[bodyKey] })).reverse();
  return `${have.length ? `<section class="card"><label><small>Grafikte göster</small><select data-chg="body-key">${options(have.map(k => [k, BODY[k][0]]), bodyKey)}</select></label>${chartBlock(BODY[bodyKey][1])}</section>` : ''}
    <section class="card fields"><h2>Ölçü ekle</h2><p class="muted">Sadece ölçtüklerini doldur.</p>
      <label>Tarih<input type="date" id="body-date" value="${localInput(Date.now()).slice(0, 10)}" max="${localInput(Date.now()).slice(0, 10)}"></label>
      <div class="three">${Object.entries(BODY).map(([k, [l, u]]) => `<label>${l} (${u})<input inputmode="decimal" id="body-${k}" autocomplete="off" placeholder="${fmtInput(list.find(b => b[k])?.[k] ?? '')}"></label>`).join('')}</div>
      <button class="wide primary" data-act="body-add">Kaydet</button></section>
    ${list.length ? `<details class="card"><summary><strong>Tüm ölçüler</strong></summary>${list.map(b => `<div class="row"><p><strong>${date(b.t)}</strong><br>
      <span class="muted">${Object.entries(BODY).filter(([k]) => b[k]).map(([k, [l, u]]) => `${l} ${fmt(b[k])} ${u}`).join(', ')}</span></p>
      <button class="ghost" data-act="body-del" data-id="${esc(b.id)}">Sil</button></div>`).join('')}</details>` : ''}`;
}

/* ---------- Ayarlar ---------- */
function settingsView() {
  const s = state.settings, mine = state.exercises.filter(e => !e.id.startsWith('d-'));
  return `<h1>Ayarlar</h1>
    <section class="card fields"><h2>Antrenman</h2>
      <label>Dinlenme süresi<select data-chg="rest">${options(restOptions, s.rest)}</select></label>
      <label>Haftalık hedef<select data-chg="goal">${options([1, 2, 3, 4, 5, 6, 7].map(n => [n, `${n} gün`]), s.goal)}</select></label>
      <label class="check"><input type="checkbox" data-chg="rpe" ${s.rpe ? 'checked' : ''}><span>Set zorluğunu da kaydet (RPE)<small>10 üzerinden: 10 son tekrar, 8 iki tekrar daha yapabilirdin</small></span></label></section>
    <section class="card"><h2>Kendi hareketlerim</h2>${mine.map(e => `<div class="row"><p>${esc(e.name)}<br><small>${esc(e.group)}, ${TYPES[e.type].label.toLocaleLowerCase('tr')}</small></p>
      <button class="ghost" data-act="ex-edit" data-id="${esc(e.id)}">Düzenle</button></div>`).join('') || '<p class="muted">Hareket seçerken adını yazarak yeni hareket ekleyebilirsin.</p>'}</section>
    <section class="card"><h2>Yedek</h2>
      <p class="muted">Kayıtların yalnızca bu telefonda durur. Ara sıra yedek al ve dosyayı Drive gibi başka bir yerde sakla.</p>
      <p class="muted">Son yedek: ${s.lastBackup ? date(s.lastBackup) : 'henüz alınmadı'}</p>
      <button class="wide primary" data-act="export">Yedek al</button>
      <button class="wide" data-act="import">Yedekten geri yükle</button>
      <button class="wide" data-act="csv">Excel için dışa aktar (CSV)</button></section>`;
}

const views = {
  workout: () => (state.active ? activeView() : state.draft ? draftView() : homeView()),
  history: historyView, progress: progressView, settings: settingsView,
};
function render() {
  chartData = [];
  document.body.dataset.scene = tab;
  document.body.classList.toggle('training', tab === 'workout' && !!(state.active || state.draft));
  $('#view').innerHTML = views[tab]();
  document.querySelectorAll('nav button').forEach(b =>
    b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if ($('#chart')) readPoint(chartData.length - 1);
}

/** Sayfa kaydıkça arka plandaki sahne kararır; yazılar rahat okunur. */
const dimScene = () => document.body.style.setProperty('--light', Math.max(0.3, 1 - scrollY / 350).toFixed(2));
addEventListener('scroll', dimScene, { passive: true });

/* ---------- Grafik ---------- */
let chartData = [];
const C = { w: 340, h: 190, l: 44, r: 14, t: 12, b: 26 };
const chartBlock = unit => (chartData.length ? `<p class="muted" id="readout" data-unit="${unit}"></p>${chart(chartData)}` : '<p class="muted">Bu ölçüt için kayıt yok.</p>');
function scales(d) {
  const ys = d.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = Math.max((hi - lo) * 0.15, 2), y0 = Math.max(0, lo - pad), y1 = hi + pad;
  const t0 = d[0].t, t1 = d[d.length - 1].t;
  return {
    y0, y1,
    x: t => (t1 === t0 ? (C.l + C.w - C.r) / 2 : C.l + (t - t0) / (t1 - t0) * (C.w - C.l - C.r)),
    y: v => C.h - C.b - (v - y0) / (y1 - y0) * (C.h - C.t - C.b),
  };
}
function chart(d) {
  const s = scales(d), pts = d.map(p => [s.x(p.t), s.y(p.y)]);
  const grid = [0, .5, 1].map(f => s.y0 + f * (s.y1 - s.y0)), digits = s.y1 >= 1000 ? 0 : 1;
  const dots = d.length > 30 ? pts.slice(-1) : pts;
  return `<svg id="chart" viewBox="0 0 ${C.w} ${C.h}" role="img" aria-label="Zamana göre gelişim grafiği">
    ${grid.map(v => `<line x1="${C.l}" x2="${C.w - C.r}" y1="${s.y(v)}" y2="${s.y(v)}" stroke="#3a2b57"/><text x="${C.l - 6}" y="${s.y(v) + 4}" text-anchor="end">${v.toLocaleString('tr-TR', { maximumFractionDigits: digits })}</text>`).join('')}
    <line id="cross" y1="${C.t}" y2="${C.h - C.b}" stroke="#b2a6c6"/>
    <polyline points="${pts.map(p => p.join()).join(' ')}" fill="none" stroke="#9a5cf0" stroke-width="2" stroke-linejoin="round"/>
    ${dots.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#9a5cf0" stroke="#07040b" stroke-width="2"/>`).join('')}
    ${d.length > 1 ? `<text x="${C.l}" y="${C.h - 6}">${date(d[0].t, SHORT)}</text><text x="${C.w - C.r}" y="${C.h - 6}" text-anchor="end">${date(d[d.length - 1].t, SHORT)}</text>` : ''}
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

/* ---------- Sayaçlar ---------- */
let audio, wakeLock, watch = null; // watch: süre tutulan hareket { i, start }
function setRest(end) {
  restEnd = end;
  try { localStorage.setItem(KEY + '.rest', end); } catch { /* sayaç yine de çalışır */ }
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
  if (!state.active || state.active.editing) { wakeLock?.release().catch(() => {}); wakeLock = null; return; }
  if (document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* pil tasarrufu engelleyebilir */ }
}
setInterval(() => {
  tickRest();
  if (state.active && $('#elapsed')) $('#elapsed').textContent = clock(Math.floor((Date.now() - state.active.start) / 1000));
  if (watch && $('#watch')) $('#watch').textContent = clock(Math.floor((Date.now() - watch.start) / 1000));
}, 250);
document.addEventListener('visibilitychange', () => { tickRest(); keepAwake(); });

/* ---------- Hareket seçici ---------- */
let region = null, pickFor = 'workout'; // 'workout', 'draft' ya da değiştirilecek hareketin sırası
function lastTrained(g) {
  const w = state.workouts.find(x => regionsOf(x).includes(g));
  return w ? daysAgo(w.start) : 'Henüz çalışılmadı';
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
const newSet = (t = 'n') => ({ w: '', r: '', e: '', t, done: false });
const newItem = (ex, count, o = {}) => ({ ex, ss: !!o.ss, lo: o.lo ?? null, hi: o.hi ?? null, target: o.target ?? null, sets: Array.from({ length: count }, () => newSet()) });
const setCount = ex => (exType(ex) === 'cardio' ? 1 : work(sessions(ex)[0]?.sets ?? []).length || 3);
function pick(ex) {
  const items = pickFor === 'draft' ? state.draft.items : state.active.items;
  if (items.some(i => i.ex === ex)) return toast('Bu hareket zaten ekli');
  if (pickFor === 'draft') items.push({ ex, sets: setCount(ex), lo: null, hi: null, ss: false });
  else if (pickFor === 'workout') items.push(newItem(ex, setCount(ex)));
  else items[pickFor] = { ...newItem(ex, items[pickFor].sets.length), ss: items[pickFor].ss };
  save(); $('#picker').close(); render();
  const cards = [...document.querySelectorAll('#view .exercise')];
  (typeof pickFor === 'number' ? cards[pickFor] : cards.at(-1))?.scrollIntoView({ block: 'center' });
}
/** Listeden çıkarma ve taşıma; süperset bağları yanlış harekete kaymasın. */
function removeAt(list, i) {
  if (list[i - 1] && !list[i].ss) list[i - 1].ss = false;
  list.splice(i, 1);
  if (list.length) list.at(-1).ss = false;
}
function moveAt(list, i, n) {
  const j = i + n;
  if (!list[j]) return;
  for (const k of [i, j, Math.min(i, j) - 1]) if (list[k]) list[k].ss = false;
  [list[i], list[j]] = [list[j], list[i]];
}

/* ---------- Pencereler ---------- */
let sheetI = 0, plateTarget = '';
function menuSheet(i) {
  sheetI = i;
  const items = state.active.items, item = items[i], e = exercise(item.ex), m = state.meta[item.ex], ed = state.active.editing;
  openSheet(e.name, `<div class="row wrap"><button data-act="item-move" data-n="-1" ${i ? '' : 'disabled'}>Yukarı taşı</button><button data-act="item-move" data-n="1" ${items[i + 1] ? '' : 'disabled'}>Aşağı taşı</button></div>
    ${e.type === 'kg' && !ed ? '<button class="wide" data-act="warmup">Isınma setleri ekle</button><button class="wide" data-act="plates">Plaka hesapla</button>' : ''}
    ${items[i + 1] ? `<button class="wide" data-act="superset">${item.ss ? 'Süperseti ayır' : `Süperset yap: ${esc(exName(items[i + 1].ex))}`}</button>` : ''}
    <button class="wide" data-act="replace">Başka hareketle değiştir</button>
    <div class="fields" style="margin-top:16px"><label>Bu hareketin dinlenme süresi<select data-chg="ex-rest">${options([['', `Genel ayar (${state.settings.rest ? clock(state.settings.rest) : 'Kapalı'})`], ...restOptions], m?.rest ?? '')}</select></label>
    <label>Kalıcı not${noteField(m?.note ?? '', 'data-meta="note"', 'Her antrenmanda görünür: sehpa ayarı, tutuş, dikkat edilecek nokta…')}</label></div>
    <button class="wide ghost" data-act="item-del">Hareketi kaldır</button>`);
}
function plateSheet() {
  const s = state.settings, w = parseWeight(plateTarget), r = w === null ? null : plateSplit(w, s.bar, s.plates);
  const result = w === null ? 'Toplam ağırlığı yaz.' : !r ? 'Bu ağırlık çubuktan hafif.'
    : `Her tarafa: <strong>${r.plates.length ? r.plates.map(fmt).join(' + ') : 'plaka gerekmez'}</strong>${r.total !== w ? `<br>Bu plakalarla tam olmuyor, en yakını ${fmt(r.total)} kg.` : ''}`;
  if ($('#sheet').open && $('#plate-out')) { $('#plate-out').innerHTML = result; return; }
  openSheet('Plaka hesapla', `<div class="fields"><label>Toplam ağırlık (kg)<input id="plate-target" inputmode="decimal" value="${esc(plateTarget)}" autocomplete="off"></label>
    <label>Çubuk<select data-chg="bar">${options([20, 15, 10, 7.5, 0].map(b => [b, b ? `${fmt(b)} kg` : 'Çubuk yok']), s.bar)}</select></label></div>
    <p id="plate-out" class="result">${result}</p><p class="muted">Salondaki plakalar</p>
    <div class="chips">${PLATES.map(p => `<label class="check"><input type="checkbox" data-chg="plate" value="${p}" ${s.plates.includes(p) ? 'checked' : ''}><span>${fmt(p)}</span></label>`).join('')}</div>`);
}
/** Hareketin sıradaki çalışma ağırlığı: yazılan ya da önerilen. */
function workWeight(item) {
  const hs = hints(item, prior(item.ex)[0]?.sets);
  const i = item.sets.findIndex((s, k) => s.t !== 'w' && !s.done && (s.w || hs[k].w));
  const j = i < 0 ? item.sets.findLastIndex(s => s.t !== 'w' && s.w) : i;
  return j < 0 ? '' : item.sets[j].w || hs[j].w;
}

function startWorkout(name, items) {
  state.active = { id: uid(), start: Date.now(), end: null, last: null, editing: false, name, note: '', items };
  tab = 'workout'; save(); keepAwake(); render(); scrollTo(0, 0);
}
const busy = () => {
  if (state.active) { toast(state.active.editing ? 'Önce düzenlediğin antrenmanı kaydet' : 'Önce devam eden antrenmanı bitir'); return true; }
  return false;
};
function openDraft(draft) {
  if (busy()) return;
  if (state.draft) { goto('workout'); return toast('Önce açık olan programı kaydet'); }
  $('#sheet').close();
  state.draft = draft; save(); goto('workout');
}
const byId = (list, b) => list.find(x => x.id === b.dataset.id);

/** Kaydedilecek setleri okur; hatalı değer varsa uyarır ve null döner. */
function collect(a) {
  const items = [];
  for (const i of a.items) {
    const sets = [];
    for (const s of i.sets) {
      if (a.editing ? !(s.w.trim() || s.r.trim()) : !s.done) continue;
      const w = parseWeight(s.w.trim() || '0'), r = parseReps(s.r), e = parseRpe(s.e);
      const bad = w === null ? `${TYPES[exType(i.ex)].w} değeri geçersiz` : r === null ? TYPES[exType(i.ex)].need : Number.isNaN(e) ? 'RPE 1 ile 10 arasında olmalı' : '';
      if (bad) { toast(`${exName(i.ex)}: ${bad}`); return null; }
      sets.push({ w, r, t: s.t, e });
    }
    if (sets.length) items.push({ ex: i.ex, ss: i.ss, sets });
  }
  if (!items.length) { toast(a.editing ? 'En az bir set yaz' : 'Önce en az bir seti ✓ ile tamamla'); return null; }
  return items;
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Dosya İndirilenler klasörüne kaydediliyor');
}
const fileDate = () => new Date().toLocaleDateString('sv');
function toCsv() {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
  const rows = [['Tarih', 'Saat', 'Antrenman', 'Hareket', 'Bölge', 'Set', 'Tür', 'Ağırlık (kg)', 'Tekrar', 'Süre (sn)', 'Mesafe (km)', 'RPE', 'Antrenman notu']];
  for (const w of [...state.workouts].reverse()) for (const i of w.items) i.sets.forEach((s, n) => {
    const e = exercise(i.ex), c = e.type === 'cardio';
    rows.push([date(w.start, { day: '2-digit', month: '2-digit', year: 'numeric' }), new Date(w.start).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }), w.name, e.name, e.group, n + 1, SET_TYPES[s.t],
      c ? '' : fmtInput(s.w), e.type === 'kg' ? s.r : '', c ? s.r * 60 : e.type === 'time' ? s.r : '', c ? fmtInput(s.w) : '', s.e ? fmtInput(s.e) : '', w.note]);
  });
  return '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
}

/* ---------- Eylemler ---------- */
const actions = {
  start() { if (!busy()) startWorkout('', []); },
  'program-start'(b) {
    if (busy()) return;
    const p = byId(state.programs, b);
    startWorkout(p.name, p.items.map(i => newItem(i.ex, i.sets, { ...i, target: i.sets })));
  },
  'program-new'() { openDraft({ id: uid(), name: '', items: [] }); },
  'program-edit'(b) { openDraft(structuredClone(byId(state.programs, b))); },
  'to-program'(b) {
    const w = byId(state.workouts, b);
    openDraft({ id: uid(), name: w.name || regionsOf(w).slice(0, 3).join(', '), items: w.items.map(i => ({ ex: i.ex, sets: Math.min(20, work(i.sets).length || 1), lo: null, hi: null, ss: i.ss })) });
  },
  samples() {
    openSheet('Hazır programlar', Object.entries(SAMPLES).map(([g, days]) => `<section class="card"><h2>${g}</h2>
      ${Object.entries(days).map(([n, items]) => `<p><strong>${n}</strong><br><span class="muted">${items.map(i => i[0]).join(', ')}</span></p>`).join('')}
      <button class="wide primary" data-act="sample-add" data-g="${g}">Programlarıma ekle</button></section>`).join('') + '<p class="muted">Ekledikten sonra istediğin gibi değiştirebilirsin.</p>');
  },
  'sample-add'(b) {
    let added = 0;
    for (const [name, items] of Object.entries(SAMPLES[b.dataset.g])) {
      if (state.programs.some(p => p.name === name)) continue;
      state.programs.push({ id: uid(), name, items: items.map(([n, sets, lo, hi]) => ({ ex: slug(n), sets, lo, hi, ss: false })) });
      added++;
    }
    save(); $('#sheet').close(); render(); toast(added ? `${added} program eklendi` : 'Bu programlar zaten ekli');
  },
  'draft-move'(b) { moveAt(state.draft.items, Number(b.dataset.i), Number(b.dataset.n)); save(); render(); },
  'draft-del'(b) { removeAt(state.draft.items, Number(b.dataset.i)); save(); render(); },
  'draft-ss'(b) { const i = state.draft.items[b.dataset.i]; i.ss = !i.ss; save(); render(); },
  'draft-save'() {
    const d = state.draft;
    d.name = d.name.trim();
    if (!d.name) { $('#draft-name').focus(); return toast('Programa bir ad ver'); }
    if (state.programs.some(p => p.id !== d.id && lower(p.name) === lower(d.name))) return toast('Bu adda bir program zaten var');
    if (!d.items.length) return toast('En az bir hareket ekle');
    for (const i of d.items) {
      if (!Number.isInteger(i.sets) || i.sets < 1 || i.sets > 20) return toast(`${exName(i.ex)}: set sayısı 1 ile 20 arasında olmalı`);
      if (Number.isNaN(i.lo) || Number.isNaN(i.hi)) return toast(`${exName(i.ex)}: hedef tam sayı olmalı`);
      if (i.lo && i.hi && i.lo > i.hi) return toast(`${exName(i.ex)}: en az değeri en çoktan büyük`);
    }
    const at = state.programs.findIndex(p => p.id === d.id);
    if (at < 0) state.programs.push(d); else state.programs[at] = d;
    state.draft = null; save(); render(); scrollTo(0, 0); toast('Program kaydedildi');
  },
  'draft-cancel'() {
    if (state.draft.items.length && !confirm('Programdaki değişiklikler kaydedilmesin mi?')) return;
    state.draft = null; save(); render(); scrollTo(0, 0);
  },
  'draft-remove'() {
    if (!confirm(`${state.draft.name} programı silinsin mi? Yaptığın antrenmanlar silinmez.`)) return;
    state.programs = state.programs.filter(p => p.id !== state.draft.id);
    state.draft = null; save(); render(); scrollTo(0, 0);
  },

  picker(b) { pickFor = b.dataset.for; region = null; $('#search').value = ''; renderPicker(); $('#picker').showModal(); $('#picker').scrollTop = 0; },
  'picker-close'() { $('#picker').close(); },
  'sheet-close'() { $('#sheet').close(); },
  region(b) { region = b.dataset.g; $('#search').value = ''; renderPicker(); $('#picker').scrollTop = 0; },
  'picker-back'() { region = null; $('#search').value = ''; renderPicker(); },
  pick(b) { pick(b.dataset.id); },
  'ex-new'(b) {
    const e = { id: uid(), name: $('#search').value.trim().slice(0, 60), group: b.dataset.g, type: b.dataset.g === 'Kardiyo' ? 'cardio' : 'kg' };
    state.exercises.push(e); pick(e.id);
  },
  'ex-edit'(b) {
    const e = byId(state.exercises, b), locked = sessions(e.id).length || state.active?.items.some(i => i.ex === e.id);
    openSheet('Hareketi düzenle', `<div class="fields"><label>Ad<input id="ex-name" value="${esc(e.name)}" maxlength="60" autocomplete="off"></label>
      <label>Bölge<select id="ex-group">${options(REGIONS.map(g => [g, g]), e.group)}</select></label>
      <label>Ne kaydedilsin?<select id="ex-type" ${locked ? 'disabled' : ''}>${options(Object.entries(TYPES).map(([k, t]) => [k, t.label]), e.type)}</select></label></div>
      ${locked ? '<p class="muted">Bu hareketle kayıt olduğu için türü değiştirilemez.</p>' : ''}
      <button class="wide primary" data-act="ex-save" data-id="${esc(e.id)}">Kaydet</button><button class="wide ghost" data-act="ex-del" data-id="${esc(e.id)}">Hareketi sil</button>`);
  },
  'ex-save'(b) {
    const e = byId(state.exercises, b), name = $('#ex-name').value.trim();
    if (!name) return toast('Hareketin adını yaz');
    if (state.exercises.some(x => x !== e && lower(x.name) === lower(name))) return toast('Bu adda bir hareket zaten var');
    Object.assign(e, { name, group: $('#ex-group').value, type: $('#ex-type').value });
    save(); $('#sheet').close(); render();
  },
  'ex-del'(b) {
    const e = byId(state.exercises, b), has = l => l?.items.some(i => i.ex === e.id);
    if ([...state.workouts, ...state.programs, state.active, state.draft].some(has)) return toast('Antrenmanda ya da programda kullanılıyor, silinemez');
    if (!confirm(`${e.name} silinsin mi?`)) return;
    state.exercises = state.exercises.filter(x => x !== e); delete state.meta[e.id];
    save(); $('#sheet').close(); render();
  },

  'set-add'(b) { state.active.items[b.dataset.i].sets.push(newSet()); save(); render(); },
  tick(b) {
    const a = state.active, item = a.items[b.dataset.i], s = item.sets[b.dataset.j], type = exType(item.ex);
    if (s.done) { s.done = false; save(); return render(); }
    const before = prior(item.ex), h = hints(item, before[0]?.sets)[b.dataset.j];
    const w = parseWeight(s.w.trim() || h.w || '0'), r = parseReps(s.r.trim() || h.r);
    if (w === null) return toast(type === 'cardio' ? 'Mesafe geçersiz, örneğin 5,2 yaz' : 'Ağırlık geçersiz, örneğin 62,5 yaz');
    if (r === null) return toast(TYPES[type].need);
    const earlier = item.sets.filter(x => x.done).map(x => ({ w: parseWeight(x.w) ?? 0, r: parseReps(x.r) ?? 0, t: x.t }));
    const old = before.flatMap(x => x.sets), records = work(old).length ? recordsIn(type, [{ w, r, t: s.t }], [...old, ...earlier]) : [];
    Object.assign(s, { w: fmtInput(w), r: String(r), done: true });
    a.last = Date.now();
    if (!save()) return;
    const next = item.ss ? a.items[Number(b.dataset.i) + 1] : null, chained = next?.sets.some(x => !x.done);
    const rest = state.meta[item.ex]?.rest ?? state.settings.rest;
    if (chained) setRest(0);
    else if (rest) {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      setRest(Date.now() + rest * 1000);
    }
    render();
    if (records.length) toast(`Yeni rekor: ${records.join(', ')}`);
    else if (chained) toast(`Süperset, sıradaki: ${exName(next.ex)}`);
  },
  finish() {
    const a = state.active, items = collect(a);
    if (!items) return;
    const lost = a.editing ? 0 : sum(a.items, i => i.sets.filter(s => !s.done && (s.w || s.r)).length);
    if (!a.editing && !confirm(lost ? `${lost} set yazılmış ama ✓ ile tamamlanmamış, kaydedilmeyecek. Bitirilsin mi?` : 'Antrenman bitirilsin mi?')) return;
    const now = Date.now(); // bitirmek unutulduysa süreyi son sete göre hesapla
    const end = a.editing ? a.end : a.last && now - a.last > 30 * 60000 ? a.last : now;
    const done = { id: a.id, start: a.start, end, name: a.name.trim(), note: a.note.trim(), items };
    const old = state.workouts;
    const records = a.editing ? [] : items.flatMap(i => recordsIn(exType(i.ex), i.sets, prior(i.ex).flatMap(s => s.sets)).map(t => `${exName(i.ex)}: ${t}`));
    state.workouts = [done, ...old.filter(w => w.id !== a.id)].sort((x, y) => y.start - x.start);
    state.active = null;
    if (!save()) { state.workouts = old; state.active = a; return; }
    keepAwake(); calMonth = calDay = null;
    if (a.editing) { calMonth = new Date(a.start).setDate(1); goto('history'); return toast('Antrenman kaydedildi'); }
    setRest(0); render(); scrollTo(0, 0);
    openSheet('Antrenman tamam', `<div class="stats"><div class="card"><small>Süre</small><strong>${minutes(done)} dk</strong></div><div class="card"><small>Set</small><strong>${sum(items, i => i.sets.length)}</strong></div>
      <div class="card"><small>Hacim</small><strong>${fmt(Math.round(workoutVolume(done)))} kg</strong></div></div>
      ${records.length ? `<section class="card"><h2>Yeni rekorlar</h2>${records.map(r => `<p>${esc(r)}</p>`).join('')}</section>` : ''}
      <button class="wide primary" data-act="sheet-close">Tamam</button>${a.name ? '' : `<button class="wide" data-act="to-program" data-id="${esc(done.id)}">Bunu program olarak kaydet</button>`}`);
  },
  cancel() {
    const a = state.active;
    if (a.editing) { if (!confirm('Yaptığın değişiklikler kaydedilmesin mi?')) return; }
    else if ((a.items.length || a.note.trim()) && !confirm('Bu antrenman silinsin mi? Girdiğin setler ve not kaydedilmez.')) return;
    state.active = null; save(); if (!a.editing) setRest(0);
    keepAwake(); goto(a.editing ? 'history' : 'workout');
  },
  repeat(b) {
    if (busy()) return;
    const w = byId(state.workouts, b);
    startWorkout(w.name, w.items.map(i => newItem(i.ex, work(i.sets).length || 1, { ss: i.ss })));
  },
  'workout-edit'(b) {
    if (busy()) return;
    const w = byId(state.workouts, b);
    state.active = { ...structuredClone(w), last: null, editing: true, items: w.items.map(i => ({ ex: i.ex, ss: i.ss, lo: null, hi: null, target: null,
      sets: i.sets.map(s => ({ w: fmtInput(s.w), r: String(s.r), e: s.e ? fmtInput(s.e) : '', t: s.t, done: false })) })) };
    save(); goto('workout');
  },
  'past-new'() {
    if (busy()) return;
    const d = new Date(); d.setDate(d.getDate() - 1); d.setSeconds(0, 0);
    state.active = { id: uid(), start: d.getTime(), end: d.getTime() + 36e5, last: null, editing: true, name: '', note: '', items: [] };
    save(); goto('workout');
  },
  'workout-del'(b) {
    const w = byId(state.workouts, b);
    if (!confirm(`${date(w.start)} antrenmanı kalıcı olarak silinsin mi?`)) return;
    state.workouts = state.workouts.filter(x => x !== w); calDay = null; save(); render();
  },

  menu(b) { menuSheet(Number(b.dataset.i)); },
  'item-move'(b) { moveAt(state.active.items, sheetI, Number(b.dataset.n)); save(); render(); menuSheet(sheetI + Number(b.dataset.n)); },
  superset() { const i = state.active.items[sheetI]; i.ss = !i.ss; save(); $('#sheet').close(); render(); },
  replace() {
    if (state.active.items[sheetI].sets.some(s => s.done || s.w || s.r)) return toast('Bu harekette yazılmış set var. Yeni hareketi ayrıca ekle.');
    $('#sheet').close(); pickFor = sheetI; region = exercise(state.active.items[sheetI].ex).group;
    $('#search').value = ''; renderPicker(); $('#picker').showModal(); $('#picker').scrollTop = 0;
  },
  'item-del'() {
    const item = state.active.items[sheetI];
    if (item.sets.some(s => s.done || s.w || s.r) && !confirm(`${exName(item.ex)} ve girdiğin setler kaldırılsın mı?`)) return;
    removeAt(state.active.items, sheetI); save(); $('#sheet').close(); render();
  },
  warmup() {
    const item = state.active.items[sheetI], w = parseWeight(workWeight(item));
    if (!w) return toast('Önce çalışma setinin ağırlığını yaz');
    const sets = warmups(w, state.settings.bar);
    if (!sets.length) return toast('Bu ağırlık için ısınma setine gerek yok');
    item.sets = [...item.sets.filter(s => s.t === 'w' && s.done), ...sets.map(s => ({ ...newSet('w'), w: fmtInput(s.w), r: String(s.r) })), ...item.sets.filter(s => s.t !== 'w')];
    save(); $('#sheet').close(); render(); toast(`${fmt(w)} kg için ${sets.length} ısınma seti eklendi`);
  },
  plates() { plateTarget = workWeight(state.active.items[sheetI]); plateSheet(); },
  stopwatch(b) {
    watch = { i: Number(b.dataset.i), start: Date.now() };
    openSheet(exName(state.active.items[watch.i].ex), '<p id="watch" class="watch">0:00</p><button class="wide primary big" data-act="watch-stop">Durdur ve sete yaz</button>');
  },
  'watch-stop'() {
    const s = Math.floor((Date.now() - watch.start) / 1000), item = state.active.items[watch.i];
    $('#sheet').close();
    if (s < 1) return;
    let set = item.sets.find(x => !x.done);
    if (!set) item.sets.push(set = newSet());
    set.r = String(Math.min(9999, s)); save(); render(); toast(`${s} saniye yazıldı, tamamlamak için ✓ işaretine dokun`);
  },

  'cal-move'(b) { const d = new Date(calMonth); calMonth = d.setMonth(d.getMonth() + Number(b.dataset.n)); calDay = null; render(); },
  'cal-day'(b) { const d = Number(b.dataset.d); calDay = calDay === d ? null : d; render(); },
  'progress-tab'(b) { progressTab = b.dataset.k; render(); },
  'week-move'(b) { weekN = Math.min(0, weekN + Number(b.dataset.n)); render(); },
  'body-add'() {
    const day = $('#body-date').value, t = new Date(`${day}T12:00`).getTime(), vals = {};
    if (!day || Number.isNaN(t)) return toast('Tarihi seç');
    for (const k in BODY) {
      const raw = $(`#body-${k}`).value.trim();
      if (!raw) continue;
      const v = parseWeight(raw);
      if (!v || v > 500 || (k === 'yag' && v > 100)) return toast(`${BODY[k][0]} değeri geçersiz`);
      vals[k] = v;
    }
    if (!Object.keys(vals).length) return toast('En az bir ölçü yaz');
    const same = state.body.find(b => dayStart(b.t) === dayStart(t));
    if (same) Object.assign(same, vals); else state.body.push({ id: uid(), t, ...vals });
    state.body.sort((a, b) => b.t - a.t);
    if (!vals[bodyKey]) bodyKey = Object.keys(vals)[0];
    save(); render(); scrollTo(0, 0); toast('Ölçü kaydedildi');
  },
  'body-del'(b) {
    const m = byId(state.body, b);
    if (!confirm(`${date(m.t)} ölçüleri silinsin mi?`)) return;
    state.body = state.body.filter(x => x !== m); save(); render();
  },
  'rest-add'(b) { setRest(Math.max(Date.now(), restEnd + b.dataset.n * 1000)); },
  'rest-stop'() { setRest(0); },
  export() { state.settings.lastBackup = Date.now(); save(); download(`spor-takip-${fileDate()}.json`, JSON.stringify(state), 'application/json'); render(); },
  csv() { if (!state.workouts.length) return toast('Henüz kayıt yok'); download(`spor-takip-${fileDate()}.csv`, toCsv(), 'text/csv'); },
  import() { $('#import-file').click(); },
};

/** Seçim kutusu ve benzeri alanlar değişince. */
const changes = {
  'progress-ex'(t) { progressEx = t.value; render(); },
  metric(t) { metric = t.value; render(); },
  'body-key'(t) { bodyKey = t.value; render(); },
  rest(t) { state.settings.rest = Number(t.value); save(); },
  goal(t) { state.settings.goal = Number(t.value); save(); },
  rpe(t) { state.settings.rpe = t.checked; save(); },
  bar(t) { state.settings.bar = Number(t.value); save(); plateSheet(); },
  plate() { state.settings.plates = [...document.querySelectorAll('[data-chg=plate]:checked')].map(x => Number(x.value)); save(); plateSheet(); },
  'ex-rest'(t) { const id = state.active.items[sheetI].ex; state.meta[id] = { note: '', ...state.meta[id], rest: t.value === '' ? null : Number(t.value) }; save(); },
  'set-type'(t) {
    const sets = state.active.items[t.dataset.i].sets, s = sets[t.dataset.j];
    if (t.value !== 'x') s.t = t.value;
    else if (sets.length === 1) toast('Son set silinemez, hareketi Seçenekler’den kaldır');
    else if (!s.done || confirm('Tamamlanmış set silinsin mi?')) sets.splice(t.dataset.j, 1);
    save(); render();
  },
  'active-name'(t) { state.active.name = t.value.trim(); save(); },
  'active-start'(t) {
    const a = state.active, start = new Date(t.value).getTime();
    if (!(start >= 0 && start <= Date.now())) { t.value = localInput(a.start); return toast('Geçmiş bir tarih seç'); }
    a.end = start + (a.end - a.start); a.start = start; save();
  },
  'active-mins'(t) {
    const a = state.active, m = parseReps(t.value);
    if (!m || m > 1440) { t.value = minutes(a); return toast('Süreyi dakika olarak yaz'); }
    a.end = a.start + m * 60000; save();
  },
};

document.addEventListener('click', e => {
  if (e.target.id === 'sheet') return $('#sheet').close(); // pencerenin dışına dokunuldu
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab) goto(b.dataset.tab);
  else if (b.dataset.act) actions[b.dataset.act](b);
});
$('#sheet').addEventListener('close', () => {
  if ($('#sheet').open) return;
  watch = null; $('#sheet-body').innerHTML = '';
  if (tab === 'workout' && state.active) render(); // kalıcı not değişmiş olabilir
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'search') renderPicker();
  else if (t.id === 'plate-target') { plateTarget = t.value; plateSheet(); }
  else if (d.note) { (d.note === 'active' ? state.active : state.workouts.find(x => x.id === d.note)).note = t.value; save(); }
  else if (d.meta) { const id = state.active.items[sheetI].ex; state.meta[id] = { rest: null, ...state.meta[id], note: t.value }; save(); }
  else if (d.f) { state.active.items[d.i].sets[d.j][d.f] = t.value; save(); }
  else if (d.draft === 'name') { state.draft.name = t.value; save(); }
  else if (d.draft) { state.draft.items[d.i][d.draft] = t.value.trim() ? parseReps(t.value) ?? NaN : null; save(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.chg) return changes[t.dataset.chg](t);
  if (t.id !== 'import-file' || !t.files[0]) return;
  let data = null;
  try { data = clean(JSON.parse(await t.files[0].text())); } catch { /* aşağıda uyarılıyor */ }
  t.value = '';
  if (!data) return alert('Bu dosya geçerli bir Spor Takip yedeği değil. Kayıtların değişmedi.');
  if (!confirm(`Yedekte ${data.workouts.length} antrenman var. Telefondaki ${state.workouts.length} antrenmanın yerine geçsin mi?`)) return;
  const old = state;
  state = data;
  if (!save()) { state = old; return; }
  calMonth = calDay = null; setRest(0); keepAwake(); render(); toast('Yedek geri yüklendi');
});
// Uygulama iki yerde açıksa birbirinin kaydını ezmesin
addEventListener('storage', e => { if (e.key === KEY) { $('#sheet').close(); $('#picker').close(); state = load(); render(); } });

render(); tickRest(); keepAwake();
navigator.storage?.persist?.();
if (navigator.serviceWorker) {
  const hadOld = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOld) toast('Yeni sürüm indirildi, uygulamayı kapatıp açınca gelecek'); });
  navigator.serviceWorker.register('sw.js');
}
