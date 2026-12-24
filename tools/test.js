// node tools/test.js
const assert = require('assert'), L = require('../logic.js');
const S = (w, r, t = 'n') => ({ w, r, t });

// Yayındaki ilk sürümün kaydı kayıpsız okunmalı
const old = {
  v: 1, settings: { rest: 120 },
  exercises: [{ id: 'd-bench-press', name: 'Bench Press', group: 'Göğüs' }, { id: 'x', name: 'Özel', group: 'Benim hareketlerim' }],
  workouts: [{ id: 'a', start: 1000, end: 2000, note: 'iyi', items: [{ ex: 'd-bench-press', sets: [{ w: 60, r: 8 }] }, { ex: 'x', sets: [{ w: 0, r: 12 }] }] }],
  active: { id: 'b', start: 3000, note: 'n', items: [{ ex: 'x', sets: [{ w: '5', r: '', done: false }] }] },
};
const c = L.clean(JSON.parse(JSON.stringify(old)));
assert.equal(c.settings.rest, 120);
assert.equal(c.workouts[0].note, 'iyi');
assert.deepEqual(c.workouts[0].items[0].sets[0], { w: 60, r: 8, t: 'n', e: null });
assert.equal(c.active.items[0].sets[0].w, '5');
assert.equal(c.active.editing, false);
assert.equal(c.exercises.find(e => e.id === 'x').group, 'Diğer');
assert.deepEqual(L.clean(JSON.parse(JSON.stringify(c))), c, 'ikinci okuma aynı sonucu vermeli');
assert.deepEqual(L.clean(L.freshState()), L.freshState());
for (const bad of [null, {}, { v: 1 }, { ...old, workouts: [{ id: 'a' }] }, { ...old, workouts: [{ ...old.workouts[0], items: [{ ex: 'yok', sets: [] }] }] }, { ...old, body: 5 }])
  assert.throws(() => L.clean(bad));

// Hazır hareketler: ilk sürümdeki kimliklerin hepsi durmalı, tekrar olmamalı
const ids = L.builtIns().map(e => e.id);
assert.equal(new Set(ids).size, ids.length);
for (const n of ['Bench Press', 'Incline Bench Press', 'Dumbbell Press', 'Incline Dumbbell Press', 'Cable Fly', 'Pec Deck', 'Şınav', 'Dips', 'Deadlift', 'Barbell Row', 'Lat Pulldown', 'Seated Cable Row', 'Dumbbell Row', 'T-Bar Row', 'Barfiks', 'Overhead Press', 'Dumbbell Shoulder Press', 'Lateral Raise', 'Face Pull', 'Rear Delt Fly', 'Shrug', 'Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Preacher Curl', 'Cable Curl', 'Triceps Pushdown', 'Skull Crusher', 'Overhead Triceps Extension', 'Close Grip Bench Press', 'Wrist Curl', 'Reverse Curl', 'Squat', 'Leg Press', 'Leg Extension', 'Lunge', 'Bulgarian Split Squat', 'Romanian Deadlift', 'Leg Curl', 'Hip Thrust', 'Hip Abduction', 'Calf Raise', 'Seated Calf Raise', 'Mekik', 'Cable Crunch', 'Leg Raise', 'Russian Twist'])
  assert(ids.includes(L.slug(n)), n);
for (const group of Object.values(L.SAMPLES)) for (const items of Object.values(group)) for (const [n] of items) assert(ids.includes(L.slug(n)), n);

// Giriş
assert.equal(L.parseWeight('62,5'), 62.5); assert.equal(L.parseWeight('-5'), null); assert.equal(L.parseWeight('1e3'), null);
assert.equal(L.parseReps('0'), null); assert.equal(L.parseReps('8'), 8);
assert.equal(L.parseRpe(''), null); assert.equal(L.parseRpe('8,5'), 8.5); assert(Number.isNaN(L.parseRpe('10,5'))); assert(Number.isNaN(L.parseRpe('0')));

// Hesaplar
assert.equal(L.oneRM(S(100, 1)), 100); assert.equal(Math.round(L.oneRM(S(60, 10))), 80); assert.equal(L.oneRM(S(20, 30)), 0);
assert.equal(L.volume([S(40, 10, 'w'), S(60, 10), S(50, 8, 'd')]), 1000);
assert.deepEqual(L.recordsIn('kg', [S(100, 5)], []), []);
assert.deepEqual(L.recordsIn('kg', [S(100, 5, 'w')], [S(60, 5)]), []);
assert.equal(L.recordsIn('kg', [S(65, 5)], [S(60, 5)]).length, 2);
assert.equal(L.recordsIn('kg', [S(60, 8)], [S(60, 5)]).length, 1);
assert.deepEqual(L.recordsIn('kg', [S(0, 12)], [S(0, 10)]), ['en çok tekrar 12']);
assert.deepEqual(L.recordsIn('time', [S(0, 60)], [S(0, 60)]), []);
assert.equal(L.nextWeight({ hi: 10, target: 2 }, [S(20, 10, 'w'), S(60, 10), S(60, 11)]), 62.5);
assert.equal(L.nextWeight({ hi: 10, target: 3 }, [S(60, 10), S(60, 10)]), null);
assert.equal(L.nextWeight({ hi: 10, target: 2 }, [S(60, 10), S(60, 9)]), null);
assert.equal(L.nextWeight({ hi: null }, [S(60, 10)]), null);

const std = [25, 20, 15, 10, 5, 2.5, 1.25];
assert.deepEqual(L.plateSplit(100, 20, std), { plates: [25, 15], total: 100 });
assert.deepEqual(L.plateSplit(62.5, 20, std), { plates: [20, 1.25], total: 62.5 });
assert.deepEqual(L.plateSplit(100, 20, [25, 20]), { plates: [20, 20], total: 100 });
assert.deepEqual(L.plateSplit(61, 20, std), { plates: [20], total: 60 });
assert.deepEqual(L.plateSplit(20, 20, std), { plates: [], total: 20 });
assert.deepEqual(L.plateSplit(60, 20, []), { plates: [], total: 20 });
assert.equal(L.plateSplit(15, 20, std), null);
assert.deepEqual(L.warmups(100, 20), [{ w: 40, r: 10 }, { w: 60, r: 6 }, { w: 80, r: 3 }]);
assert.deepEqual(L.warmups(20, 20), []);
assert.deepEqual(L.warmups(30, 20).map(s => s.w), [20, 25]);

// Hafta ve seri
const at = (y, m, d) => new Date(y, m - 1, d, 18).getTime(), W = (...a) => ({ start: at(...a) });
assert.equal(new Date(L.weekStart(at(2026, 12, 27))).getDate(), 21); // pazar, 21 Aralık pazartesi haftasında
assert.equal(new Date(L.weekStart(at(2026, 12, 21))).getDate(), 21);
assert.equal(new Date(L.weekStart(at(2027, 1, 1), -1)).getDate(), 21);
const now = at(2026, 12, 24);
assert.equal(L.streak([], 1, now), 0);
assert.equal(L.streak([W(2026, 12, 15), W(2026, 12, 17), W(2026, 12, 8), W(2026, 12, 9)], 2, now), 2, 'bu hafta henüz dolmadıysa seri bozulmaz');
assert.equal(L.streak([W(2026, 12, 22), W(2026, 12, 23), W(2026, 12, 15), W(2026, 12, 17)], 2, now), 2);
assert.equal(L.streak([W(2026, 12, 15), W(2026, 12, 15)], 2, now), 0, 'aynı gün iki antrenman tek gün sayılır');
console.log('Tüm testler geçti');
