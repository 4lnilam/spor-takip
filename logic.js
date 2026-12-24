'use strict';
/* Veri yapısı ve hesaplar. Ekranla ilgisi yok; tools/test.js bunları sınar. */

// Hazır hareketlerin adını değiştirme: kimlikleri addan üretiliyor. Bölgesini değiştirmek serbest.
const DEFAULTS = {
  'Göğüs': ['Bench Press', 'Incline Bench Press', 'Decline Bench Press', 'Dumbbell Press', 'Incline Dumbbell Press', 'Chest Press Machine', 'Cable Fly', 'Dumbbell Fly', 'Pec Deck', 'Şınav', 'Dips'],
  'Sırt': ['Deadlift', 'Barbell Row', 'Lat Pulldown', 'Seated Cable Row', 'Dumbbell Row', 'T-Bar Row', 'Barfiks', 'Chin Up', 'Straight Arm Pulldown', 'Hyperextension'],
  'Omuz': ['Overhead Press', 'Dumbbell Shoulder Press', 'Arnold Press', 'Lateral Raise', 'Front Raise', 'Face Pull', 'Rear Delt Fly', 'Shrug', 'Upright Row'],
  'Biceps': ['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Incline Dumbbell Curl', 'Concentration Curl', 'Preacher Curl', 'Cable Curl'],
  'Triceps': ['Triceps Pushdown', 'Skull Crusher', 'Overhead Triceps Extension', 'Close Grip Bench Press', 'Triceps Kickback', 'Bench Dips'],
  'Ön kol': ['Wrist Curl', 'Reverse Curl', 'Farmer Walk'],
  'Ön bacak': ['Squat', 'Front Squat', 'Hack Squat', 'Goblet Squat', 'Leg Press', 'Leg Extension', 'Lunge', 'Bulgarian Split Squat'],
  'Arka bacak': ['Romanian Deadlift', 'Leg Curl', 'Seated Leg Curl', 'Good Morning'],
  'Kalça': ['Hip Thrust', 'Hip Abduction', 'Hip Adduction', 'Glute Kickback', 'Sumo Deadlift'],
  'Baldır': ['Calf Raise', 'Seated Calf Raise'],
  'Karın': ['Mekik', 'Cable Crunch', 'Leg Raise', 'Russian Twist', 'Plank', 'Side Plank', 'Ab Wheel'],
  'Kardiyo': ['Koşu Bandı', 'Yürüyüş', 'Koşu', 'Bisiklet', 'Eliptik', 'Kürek Makinesi', 'Merdiven', 'İp Atlama'],
};
const REGIONS = [...Object.keys(DEFAULTS), 'Diğer'];
const TIMED = ['Plank', 'Side Plank', 'Farmer Walk'];

/* Her sette iki sayı var: w ve r. Anlamları hareketin türüne göre değişir. */
const TYPES = {
  kg: { label: 'Ağırlık ve tekrar', w: 'kg', r: 'Tekrar', need: 'Tekrar sayısını yaz' },
  time: { label: 'Süre (saniye)', w: 'Ek kg', r: 'Saniye', need: 'Süreyi saniye olarak yaz' },
  cardio: { label: 'Kardiyo (km ve dakika)', w: 'km', r: 'Dakika', need: 'Süreyi dakika olarak yaz' },
};
const SET_TYPES = { n: 'Normal', w: 'Isınma', d: 'Drop set', f: 'Tükeniş' };
const BODY = {
  kilo: ['Kilo', 'kg'], yag: ['Yağ oranı', '%'], omuz: ['Omuz', 'cm'], gogus: ['Göğüs', 'cm'], kol: ['Kol', 'cm'],
  bel: ['Bel', 'cm'], kalca: ['Kalça', 'cm'], bacak: ['Üst bacak', 'cm'], baldir: ['Baldır', 'cm'],
};
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];
const NOTE_MAX = 2000;

/* [hareket, set, en az tekrar, en çok tekrar] */
const SAMPLES = {
  'İtiş / Çekiş / Bacak (3 gün)': {
    'İtiş': [['Bench Press', 4, 6, 10], ['Incline Dumbbell Press', 3, 8, 12], ['Overhead Press', 3, 8, 10], ['Lateral Raise', 3, 12, 15], ['Triceps Pushdown', 3, 10, 15]],
    'Çekiş': [['Barbell Row', 4, 6, 10], ['Lat Pulldown', 3, 8, 12], ['Seated Cable Row', 3, 8, 12], ['Face Pull', 3, 12, 15], ['Barbell Curl', 3, 8, 12]],
    'Bacak': [['Squat', 4, 6, 10], ['Romanian Deadlift', 3, 8, 12], ['Leg Press', 3, 10, 15], ['Leg Curl', 3, 10, 15], ['Calf Raise', 4, 10, 15]],
  },
  'Üst / Alt vücut (2 gün)': {
    'Üst vücut': [['Bench Press', 4, 6, 10], ['Barbell Row', 4, 6, 10], ['Dumbbell Shoulder Press', 3, 8, 12], ['Lat Pulldown', 3, 8, 12], ['Dumbbell Curl', 2, 10, 15], ['Triceps Pushdown', 2, 10, 15]],
    'Alt vücut': [['Squat', 4, 6, 10], ['Romanian Deadlift', 3, 8, 12], ['Leg Extension', 3, 10, 15], ['Leg Curl', 3, 10, 15], ['Calf Raise', 4, 10, 15], ['Cable Crunch', 3, 10, 15]],
  },
  'Tüm vücut (2 gün)': {
    'Tüm vücut A': [['Squat', 3, 6, 10], ['Bench Press', 3, 6, 10], ['Barbell Row', 3, 6, 10], ['Lateral Raise', 2, 12, 15], ['Plank', 3, 30, 60]],
    'Tüm vücut B': [['Romanian Deadlift', 3, 8, 10], ['Overhead Press', 3, 6, 10], ['Lat Pulldown', 3, 8, 12], ['Leg Press', 3, 10, 15], ['Barbell Curl', 2, 10, 15]],
  },
};

const uid = () => crypto.randomUUID();
const slug = name => 'd-' + name.toLowerCase().replace(/\s+/g, '-');
const builtIns = () => Object.entries(DEFAULTS).flatMap(([group, names]) => names.map(name => ({
  id: slug(name), name, group, type: group === 'Kardiyo' ? 'cardio' : TIMED.includes(name) ? 'time' : 'kg',
})));
const defaultSettings = () => ({ rest: 90, rpe: false, goal: 3, bar: 20, plates: PLATES.filter(p => p >= 1.25), lastBackup: 0 });
const freshState = () => ({
  v: 1, exercises: builtIns(), meta: {}, programs: [], draft: null, workouts: [], active: null, body: [], settings: defaultSettings(),
});

/** Yedek dosyası ya da kayıtlı veri: yapısı bozuksa hata fırlatır, temiz bir kopya döndürür. Eski sürüm kayıtlarını da okur. */
function clean(d) {
  const fail = () => { throw new Error('Geçersiz veri'); };
  const str = x => (typeof x === 'string' && x ? x : fail());
  const num = x => (Number.isFinite(x) && x >= 0 ? x : fail());
  const time = x => (num(x) <= 8.64e15 ? x : fail());
  const arr = x => (Array.isArray(x) ? x : fail());
  const text = (x, max = NOTE_MAX) => (typeof x === 'string' ? x.slice(0, max) : '');
  const oneOf = (x, list, def) => (list.includes(x) ? x : def);
  const opt = x => (Number.isInteger(x) && x > 0 && x <= 9999 ? x : null);
  if (!d || d.v !== 1) fail();

  // Hazır hareketler her zaman güncel listeden gelir, kullanıcının ekledikleri korunur
  const base = builtIns(), baseIds = new Set(base.map(e => e.id));
  const exercises = base.concat(arr(d.exercises).filter(e => !baseIds.has(e.id)).map(e => ({
    id: str(e.id), name: str(e.name), group: oneOf(e.group, REGIONS, 'Diğer'), type: oneOf(e.type, Object.keys(TYPES), 'kg'),
  })));
  const ids = new Set(exercises.map(e => e.id));
  const exId = x => (ids.has(x) ? x : fail());

  const meta = {};
  for (const [id, m] of Object.entries(d.meta ?? {})) {
    if (!ids.has(id) || !m) continue;
    meta[id] = { note: text(m.note), rest: Number.isInteger(m.rest) && m.rest >= 0 && m.rest <= 600 ? m.rest : null };
  }
  const program = p => ({
    id: str(p.id), name: text(p.name, 60),
    items: arr(p.items).map(i => ({ ex: exId(i.ex), sets: Math.min(20, opt(i.sets) ?? 3), lo: opt(i.lo), hi: opt(i.hi), ss: !!i.ss })),
  });
  const setType = s => oneOf(s.t, Object.keys(SET_TYPES), 'n');
  const workouts = arr(d.workouts).map(w => ({
    id: str(w.id), start: time(w.start), end: time(w.end), name: text(w.name, 60), note: text(w.note),
    items: arr(w.items).map(i => ({
      ex: exId(i.ex), ss: !!i.ss,
      sets: arr(i.sets).map(s => ({ w: num(s.w), r: num(s.r), t: setType(s), e: s.e > 0 && s.e <= 10 ? Number(s.e) : null })),
    })),
  })).sort((a, b) => b.start - a.start);
  const a = d.active;
  const active = a ? {
    id: str(a.id), start: time(a.start), end: a.end ? time(a.end) : null, last: a.last ? time(a.last) : null,
    editing: !!a.editing, name: text(a.name, 60), note: text(a.note),
    items: arr(a.items).map(i => ({
      ex: exId(i.ex), ss: !!i.ss, lo: opt(i.lo), hi: opt(i.hi), target: opt(i.target),
      sets: arr(i.sets).map(s => ({ w: String(s.w ?? ''), r: String(s.r ?? ''), e: String(s.e ?? ''), t: setType(s), done: !!s.done })),
    })),
  } : null;
  const body = arr(d.body ?? []).map(b => {
    const out = { id: str(b.id), t: time(b.t) };
    for (const k in BODY) if (Number.isFinite(b[k]) && b[k] > 0) out[k] = b[k];
    return out;
  }).sort((x, y) => y.t - x.t);

  const s = d.settings ?? {}, def = defaultSettings();
  return {
    v: 1, exercises, meta, programs: arr(d.programs ?? []).map(program), draft: d.draft ? program(d.draft) : null, workouts, active, body,
    settings: {
      rest: Number.isInteger(s.rest) && s.rest >= 0 && s.rest <= 600 ? s.rest : def.rest,
      rpe: !!s.rpe,
      goal: Number.isInteger(s.goal) && s.goal >= 1 && s.goal <= 7 ? s.goal : def.goal,
      bar: Number.isFinite(s.bar) && s.bar >= 0 && s.bar <= 50 ? s.bar : def.bar,
      plates: Array.isArray(s.plates) ? PLATES.filter(p => s.plates.includes(p)) : def.plates,
      lastBackup: Number.isFinite(s.lastBackup) ? s.lastBackup : 0,
    },
  };
}

/* ---------- Giriş okuma ---------- */
const fmtInput = n => String(n).replace('.', ',');
const parseWeight = s => { const t = s.trim().replace(',', '.'); return /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Number(t) : null; };
const parseReps = s => (/^[1-9]\d{0,3}$/.test(s.trim()) ? Number(s) : null);
/** Boşsa null, geçersizse NaN */
const parseRpe = s => {
  const t = s.trim().replace(',', '.');
  return !t ? null : /^\d{1,2}(\.5)?$/.test(t) && t >= 1 && t <= 10 ? Number(t) : NaN;
};

/* ---------- Hesaplar ---------- */
const work = sets => sets.filter(s => s.t !== 'w'); // ısınma setleri rekora ve hacme girmez
/** Tahmini 1 tekrar maksimumu (Epley). 15 tekrarın üstünde güvenilir olmadığı için 0 döner. */
const oneRM = s => (s.r === 1 ? s.w : s.r > 15 ? 0 : s.w * (1 + s.r / 30));
const peak = (list, f) => list.reduce((m, x) => Math.max(m, f(x)), 0);
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const volume = sets => sum(work(sets), s => s.w * s.r);

/** Hareketin ölçütleri; ilki varsayılan. */
function metricsFor(type, weighted) {
  if (type === 'cardio') return [
    { k: 'min', label: 'Süre', unit: 'dk', f: s => sum(s, x => x.r) }, { k: 'km', label: 'Mesafe', unit: 'km', f: s => sum(s, x => x.w) }];
  if (type === 'time') return [
    { k: 'max', label: 'En uzun süre', unit: 'sn', f: s => peak(s, x => x.r) }, { k: 'sum', label: 'Toplam süre', unit: 'sn', f: s => sum(s, x => x.r) }];
  const reps = [{ k: 'reps', label: 'En çok tekrar', unit: 'tekrar', f: s => peak(s, x => x.r) }, { k: 'sum', label: 'Toplam tekrar', unit: 'tekrar', f: s => sum(s, x => x.r) }];
  return weighted ? [
    { k: 'max', label: 'En yüksek ağırlık', unit: 'kg', f: s => peak(s, x => x.w) },
    { k: 'rm', label: 'Tahmini 1 tekrar', unit: 'kg', f: s => Math.round(peak(s, oneRM) * 10) / 10 },
    { k: 'vol', label: 'Hacim', unit: 'kg', f: volume }, ...reps] : reps;
}

/** Yeni setler eski setlere göre hangi rekorları kırıyor? İlk antrenmanda rekor sayılmaz. */
function recordsIn(type, sets, old) {
  sets = work(sets); old = work(old);
  if (!old.length || !sets.length) return [];
  const beat = (f, text) => { const v = peak(sets, f); return v > peak(old, f) + 1e-9 ? [text(v)] : []; };
  const n = v => v.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  if (type === 'cardio') return [...beat(s => s.r, v => `en uzun süre ${n(v)} dk`), ...beat(s => s.w, v => `en uzun mesafe ${v.toLocaleString('tr-TR')} km`)];
  if (type === 'time') return beat(s => s.r, v => `en uzun süre ${n(v)} sn`);
  if (!peak(old, s => s.w) && !peak(sets, s => s.w)) return beat(s => s.r, v => `en çok tekrar ${n(v)}`);
  return [...beat(s => s.w, v => `en yüksek ağırlık ${v.toLocaleString('tr-TR')} kg`), ...beat(oneRM, v => `tahmini 1 tekrar ${n(v)} kg`)];
}

/** Hedefin üst sınırı bütün setlerde yapıldıysa önerilen yeni ağırlık, yoksa null. */
function nextWeight(item, lastSets) {
  const sets = work(lastSets ?? []);
  if (!item.hi || !sets.length || sets.length < (item.target ?? 1)) return null;
  const w = peak(sets, s => s.w);
  return w > 0 && sets.every(s => s.w === w && s.r >= item.hi) ? w + 2.5 : null;
}

/** Çubuğun bir tarafına takılacak plakalar. Tam olmuyorsa altındaki en yakın ağırlık. */
function plateSplit(target, bar, plates) {
  if (target < bar) return null;
  const U = 4, side = Math.floor((target - bar) / 2 * U + 1e-9); // 0,25 kg'lık adımlar
  const best = Array(side + 1).fill(null);
  best[0] = [];
  for (let i = 1; i <= side; i++) for (const p of plates) { // büyükten küçüğe
    const prev = best[i - p * U];
    if (prev && (!best[i] || prev.length + 1 < best[i].length)) best[i] = [...prev, p];
  }
  let i = side;
  while (!best[i]) i--;
  return { plates: best[i].sort((a, b) => b - a), total: bar + i * 2 / U };
}

/** Çalışma ağırlığına göre ısınma setleri. */
function warmups(weight, bar) {
  const seen = new Set();
  return [[0.4, 10], [0.6, 6], [0.8, 3]].map(([f, r]) => ({ w: Math.max(Math.min(bar, weight), Math.round(weight * f / 2.5) * 2.5), r }))
    .filter(s => s.w > 0 && s.w < weight && !seen.has(s.w) && seen.add(s.w));
}

/* ---------- Tarih ---------- */
const dayStart = t => new Date(t).setHours(0, 0, 0, 0);
/** Pazartesi 00:00; n hafta kaydırılabilir. */
function weekStart(t, n = 0) {
  const d = new Date(dayStart(t));
  return d.setDate(d.getDate() - (d.getDay() + 6) % 7 + n * 7);
}
/** Haftada kaç farklı gün çalışıldı? */
const daysIn = (workouts, from, to) => new Set(workouts.filter(w => w.start >= from && w.start < to).map(w => dayStart(w.start))).size;
/** Hedefin üst üste tutturulduğu hafta sayısı. İçinde bulunulan hafta seriyi bozmaz. */
function streak(workouts, goal, now) {
  const hit = n => daysIn(workouts, weekStart(now, n), weekStart(now, n + 1)) >= goal;
  let count = hit(0) ? 1 : 0;
  for (let n = -1; hit(n); n--) count++;
  return count;
}

if (typeof module !== 'undefined') module.exports = {
  DEFAULTS, REGIONS, SAMPLES, PLATES, builtIns, freshState, clean, slug, parseWeight, parseReps, parseRpe, work, oneRM, volume,
  metricsFor, recordsIn, nextWeight, plateSplit, warmups, weekStart, daysIn, streak,
};
