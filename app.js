'use strict';

const KEY = 'ladder-log-v1';
const HEAVY = [2, 3, 2, 3, 3, 4, 2];
const LIGHT = [2, 2, 2, 3, 1, 3, 1];
const DAYS = ['Mon', 'Tue', 'Thu', 'Fri'];
const EX = {
  db: { name: 'Dumbbell press', wk: 'db' },
  pu: { name: 'Pull-ups', wk: 'pu', plus: true },
  hs: { name: 'Hack squats', wk: 'hs' },
  kb: { name: 'Kettlebell press', wk: 'kb', arm: true },
  fs: { name: 'KB front squats', wk: 'kb' },
  sw: { name: 'Kettlebell swings', wk: 'kb' },
};
const REST_LABEL = { short: 'Light set', medium: 'Heavy set', long: 'Between rounds', test: 'Max test' };
const DEFAULTS = {
  cycle: 1,
  weights: { db: 22.5, pu: 20, hs: 85, kb: 16 },
  rest: { short: 60, medium: 90, long: 150, test: 180 },
  cur: { week: 1, day: 'Mon' },
  log: {},
  timer: null,
  sound: true,
  tab: 'workout',
};

let S = load();
let audio = null;
let lastBeepEnd = 0;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...raw, weights: { ...DEFAULTS.weights, ...raw.weights }, rest: { ...DEFAULTS.rest, ...raw.rest }, cur: { ...DEFAULTS.cur, ...raw.cur } };
  } catch { return structuredClone(DEFAULTS); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r25 = (x) => Math.round(x / 2.5) * 2.5;
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmtW = (ex, w) => (w === null || w === '' ? '–' : `${EX[ex].plus ? '+' : ''}${w} kg`);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const sid = (week, day, cycle = S.cycle) => `c${cycle}-w${week}-${day}`;

/* ---------- plan ---------- */

function buildSession(week, day, weights = S.weights) {
  const heavy = day === 'Mon' || day === 'Tue';
  const upper = day === 'Mon' || day === 'Thu';
  const blocks = [];
  const set = (ex, reps, rest, extra = {}) => ({ ex, reps, rest, w: weights[EX[ex].wk], ...extra });
  let title, summary;

  if (week === 8 && heavy) {
    title = upper ? 'Upper test' : 'Lower test';
    summary = 'Work up to a clean 5-rep max. Stop at the first slow rep.';
    const test = (ex, steps, reps = 5) => blocks.push({
      title: `${EX[ex].name} test`,
      hint: reps === 5 ? 'clean 5-rep max' : 'clean reps, each arm',
      sets: steps.map((w) => set(ex, reps, 'test', { w, test: true })),
    });
    if (upper) {
      test('db', [2.5, 5, 7.5].map((d) => weights.db + d));
      test('pu', [5, 7.5, 10].map((d) => weights.pu + d));
      test('kb', [weights.kb + 4, weights.kb + 4], 3);
    } else {
      test('hs', [10, 15, 20].map((d) => weights.hs + d));
    }
  } else {
    const rounds = week === 8 ? 2 : (heavy ? HEAVY : LIGHT)[week - 1];
    const ladder = heavy ? [2, 4, 6] : [2, 4];
    const kind = week === 8 ? 'easy' : heavy ? 'heavy' : 'light';
    title = `${upper ? 'Upper' : 'Lower'} ${kind}${week === 7 ? ' · deload' : ''}`;
    summary = `${rounds} round${rounds > 1 ? 's' : ''} of ${ladder.join('-')}`;
    const restFor = (reps, last) => (last ? 'long' : reps >= 6 ? 'medium' : 'short');

    for (let r = 1; r <= rounds; r++) {
      const sets = [];
      ladder.forEach((reps, i) => {
        const last = i === ladder.length - 1;
        if (upper) {
          sets.push(set('db', reps, restFor(reps, false)));
          sets.push(set('pu', reps, restFor(reps, last)));
        } else {
          sets.push(set('hs', reps, restFor(reps, last)));
        }
      });
      blocks.push({ title: `Round ${r}`, hint: upper ? 'press, then pull' : 'hack squats', sets });
    }
    if (upper) {
      const kl = heavy ? [1, 2, 3] : [1, 2];
      const kr = heavy && week < 8 ? rounds + 1 : rounds;
      for (let r = 1; r <= kr; r++) {
        blocks.push({
          title: `Kettlebell press · round ${r}`, hint: 'weaker arm first',
          sets: kl.map((reps, i) => set('kb', reps, i === kl.length - 1 ? 'medium' : 'short')),
        });
      }
    } else if (week < 8) {
      if (day === 'Tue') blocks.push({ title: 'Kettlebell front squats', hint: 'easy, full depth', sets: [1, 2, 3].map(() => set('fs', 5, 'medium')) });
      else blocks.push({ title: 'Kettlebell swings', hint: 'hard-style, chest height', sets: [1, 2, 3, 4, 5].map(() => set('sw', 10, 'short')) });
    }
  }
  const sets = blocks.flatMap((b) => b.sets);
  sets.forEach((s, i) => { s.i = i; });
  return { week, day, title, summary, upper, heavy, blocks, sets };
}

function entry(id, create) {
  if (!S.log[id] && create) S.log[id] = { sets: {}, notes: '', finished: false, date: null };
  return S.log[id] || { sets: {}, notes: '', finished: false, date: null };
}
function setVal(sess, e, i) {
  const s = sess.sets[i];
  return { w: s.w, r: s.reps, rpe: '', done: false, ...(e.sets[i] || {}) };
}
function doneCount(sess, e) { return sess.sets.filter((s) => e.sets[s.i]?.done).length; }
function status(week, day) {
  const e = S.log[sid(week, day)];
  if (!e) return '';
  if (e.finished) return 'done';
  return Object.values(e.sets).some((s) => s.done) ? 'part' : '';
}
function allSessions() { const a = []; for (let w = 1; w <= 8; w++) for (const d of DAYS) a.push({ week: w, day: d }); return a; }
function step(dir) {
  const all = allSessions();
  const i = all.findIndex((x) => x.week === S.cur.week && x.day === S.cur.day) + dir;
  if (all[i]) { S.cur = all[i]; save(); render(); window.scrollTo(0, 0); }
}

/* ---------- views ---------- */

function render() {
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  $('#view').innerHTML = { workout: vWorkout, plan: vPlan, timer: vTimer, results: vResults, settings: vSettings }[S.tab]();
  tick();
}

function warmup(sess) {
  const w = S.weights;
  const common = `
    <li><b>3 min</b> easy cardio until warm</li>
    <li><b>3 circuits:</b> 5 paused goblet squats, 5 hip bridges, 5 halos each way</li>`;
  if (sess.upper) return `${common}
    <li><b>Hang</b> 2 × 15–20 s, then 5 scapular pulls</li>
    <li><b>Dumbbell press:</b> ${r25(w.db * 0.5)} kg × 5, ${r25(w.db * 0.75)} kg × 3</li>
    <li><b>Pull-ups:</b> bodyweight × 3, +${r25(w.pu * 0.5)} kg × 2</li>
    <li><b>Kettlebell press:</b> lighter bell × 3 per arm before the ladders</li>`;
  return `${common}
    <li><b>Hack squats:</b> ${r25(w.hs * 0.5)} kg × 5, ${r25(w.hs * 0.7)} kg × 3, ${r25(w.hs * 0.85)} kg × 2</li>`;
}

function rpeOptions(v) {
  let o = '<option value="">RPE</option>';
  for (let x = 5; x <= 10; x += 0.5) o += `<option ${String(v) === String(x) ? 'selected' : ''}>${x}</option>`;
  return o;
}

function vWorkout() {
  const { week, day } = S.cur;
  const sess = buildSession(week, day);
  const e = entry(sid(week, day));
  const done = doneCount(sess, e);
  const nextI = sess.sets.find((s) => !e.sets[s.i]?.done)?.i;
  const used = [...new Set(sess.sets.filter((s) => !s.test).map((s) => s.ex))];
  const idx = allSessions().findIndex((x) => x.week === week && x.day === day);

  const blocks = sess.blocks.map((b) => `
    <section class="card">
      <div class="block-title"><span>${b.title}</span><span class="muted small">${b.hint}</span></div>
      <div class="cols"><span>Set</span><span>kg</span><span>Reps</span><span>RPE</span><span></span></div>
      ${b.sets.map((s) => {
        const v = setVal(sess, e, s.i);
        return `<div class="set ${v.done ? 'done' : ''} ${s.i === nextI ? 'next' : ''}" data-i="${s.i}">
          <div class="name">${EX[s.ex].name}<span>${s.reps} rep${s.reps > 1 ? 's' : ''}${EX[s.ex].arm ? ' per arm' : ''} · ${mmss(S.rest[s.rest])} rest</span></div>
          <input inputmode="decimal" data-f="w" value="${esc(v.w ?? '')}" aria-label="Weight">
          <input inputmode="numeric" data-f="r" value="${esc(v.r ?? '')}" aria-label="Reps">
          <select data-f="rpe" class="${v.rpe === '' ? 'empty' : ''}" aria-label="RPE">${rpeOptions(v.rpe)}</select>
          <button class="check" data-act="check" aria-label="Done">✓</button>
        </div>`;
      }).join('')}
    </section>`).join('');

  return `
    <div class="head">
      <button class="iconbtn" data-act="prev" ${idx === 0 ? 'disabled' : ''} aria-label="Previous">‹</button>
      <div class="grow"><div class="eyebrow">WEEK ${week} · ${day.toUpperCase()}</div><h1>${sess.title}</h1></div>
      <button class="iconbtn" data-act="next" ${idx === 31 ? 'disabled' : ''} aria-label="Next">›</button>
    </div>
    <section class="card">
      <p>${sess.summary}</p>
      <div class="chips">${used.map((k) => `<span class="chip">${EX[k].name} <b>${fmtW(k, S.weights[EX[k].wk])}</b></span>`).join('')}</div>
      <div class="bar"><i id="prog" style="width:${(done / sess.sets.length) * 100}%"></i></div>
      <p class="muted small" style="margin-top:8px"><span id="progtxt">${done} of ${sess.sets.length} sets</span>${e.finished ? ' · finished ' + esc(e.date || '') : ''}</p>
    </section>
    <details class="card"><summary>Warm-up</summary><ul>${warmup(sess)}</ul></details>
    <details class="card"><summary>Stop signals</summary><ul>
      <li><b>Reps slow down</b> at the end of a set</li>
      <li><b>Pauses</b> between reps to finish it</li>
      <li><b>Technique changes:</b> swinging, leaning, shorter range</li>
      <li>End the ladder there and repeat this week instead of moving on.</li></ul></details>
    ${blocks}
    <section class="card">
      <div class="block-title"><span>Notes</span><span class="muted small">how it felt, sleep, pain</span></div>
      <textarea data-f="notes" placeholder="Optional">${esc(e.notes)}</textarea>
    </section>
    <button class="btn" data-act="finish">${e.finished ? 'Finished ✓ · go to next' : 'Finish session'}</button>`;
}

function vPlan() {
  const rows = [];
  for (let w = 1; w <= 8; w++) {
    rows.push(`<div class="week"><span class="wl">Week ${w}</span>${DAYS.map((d) => {
      const s = buildSession(w, d);
      const cur = S.cur.week === w && S.cur.day === d ? 'cur' : '';
      const label = w === 8 && s.heavy ? 'test' : `${s.summary.split(' ')[0]} × ${s.heavy ? '2-4-6' : '2-4'}`;
      return `<button class="cell ${status(w, d)} ${cur}" data-act="open" data-week="${w}" data-day="${d}"><b>${d}</b>${label}</button>`;
    }).join('')}</div>`);
  }
  const w = S.weights;
  return `
    <h1>Plan</h1><p class="muted">Cycle ${S.cycle} · 8 weeks · tap a day to open it</p>
    <h2>Sessions</h2>${rows.join('')}
    <p class="muted small" style="margin:10px 4px">Mon upper heavy · Tue lower heavy · Thu upper light · Fri lower light. Highlighted = finished, amber border = started.</p>
    <h2>Working weights</h2>
    <section class="card"><table>
      <tr><td>Dumbbell press</td><td>${w.db} kg</td></tr><tr><td>Pull-ups</td><td>+${w.pu} kg</td></tr>
      <tr><td>Hack squats</td><td>${w.hs} kg</td></tr><tr><td>Kettlebell</td><td>${w.kb} kg</td></tr></table></section>
    <h2>How it works</h2>
    <details class="card"><summary>Ladders</summary><ul>
      <li><b>2-4-6</b> means a set of 2, a set of 4, a set of 6. That is one round.</li>
      <li>Upper days alternate press and pull-up at each step, then kettlebell press ladders.</li>
      <li>Light days drop the top step: 2-4, and 1-2 for the kettlebell.</li></ul></details>
    <details class="card"><summary>Progression</summary><ul>
      <li>Weights stay fixed for weeks 1–7; only the number of rounds changes.</li>
      <li>Week 6 is the peak, week 7 a deload, week 8 the test.</li>
      <li>Never go to failure. A session should end with reps to spare.</li>
      <li>After the test, Results suggests the next cycle's weights.</li></ul></details>
    <details class="card"><summary>RPE scale</summary><ul>
      <li><b>6</b> could do 4 more reps · <b>7</b> 3 more · <b>8</b> 2 more · <b>9</b> 1 more · <b>10</b> nothing left</li>
      <li>Most sets here should land at 6–8. Regular 9s mean the weight is too heavy.</li></ul></details>`;
}

function vTimer() {
  const c = 2 * Math.PI * 54;
  return `
    <h1>Rest timer</h1><p class="muted">Starts by itself when you tick a set</p>
    <div class="ring">
      <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="54"/><circle class="prog" id="ring" cx="60" cy="60" r="54" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg>
      <div class="num"><strong id="t-time">0:00</strong><span class="muted" id="t-label">Ready</span></div>
    </div>
    <div class="trow">
      <button class="btn ghost" data-act="timer-add" data-sec="-15">−15s</button>
      <button class="btn ghost" data-act="timer-stop">Stop</button>
      <button class="btn ghost" data-act="timer-add" data-sec="15">+15s</button>
    </div>
    <h2>Presets by load</h2>
    <div class="presets">
      ${preset('short', 'Light set', 'sets of 1–4 reps')}
      ${preset('medium', 'Heavy set', 'sets of 5–6 reps')}
      ${preset('long', 'Between rounds', 'after a full ladder')}
      ${preset('test', 'Max test', 'week 8 attempts')}
    </div>
    <p class="muted small" style="margin:12px 4px">Change the durations in Settings. Keep the page open for the sound and vibration at zero.</p>`;
}
const preset = (k, name, sub) => `<button class="preset" data-act="timer-start" data-kind="${k}"><strong>${mmss(S.rest[k])}</strong>${name}<br><span>${sub}</span></button>`;

/* ---------- results ---------- */

function loggedSessions() {
  return Object.keys(S.log).map((id) => {
    const m = id.match(/^c(\d+)-w(\d+)-(\w+)$/);
    return m && { id, cycle: +m[1], week: +m[2], day: m[3], e: S.log[id] };
  }).filter((x) => x && Object.values(x.e.sets).some((s) => s.done))
    .sort((a, b) => a.cycle - b.cycle || a.week - b.week || DAYS.indexOf(a.day) - DAYS.indexOf(b.day));
}
function doneSets(x) {
  const sess = buildSession(x.week, x.day);
  return sess.sets.map((s) => ({ ...s, ...setVal(sess, x.e, s.i) })).filter((s) => s.done);
}
function nextWeights() {
  const best = {};
  for (const x of loggedSessions().filter((y) => y.cycle === S.cycle && y.week === 8)) {
    for (const s of doneSets(x)) {
      if (!s.test) continue;
      const w = num(s.w), r = num(s.r);
      if (w === null || r === null || r < s.reps) continue;
      best[s.ex] = Math.max(best[s.ex] ?? -Infinity, w);
    }
  }
  if (!Object.keys(best).length) return null;
  const out = { ...S.weights };
  for (const k of ['db', 'pu', 'hs']) if (best[k] !== undefined) out[k] = r25(best[k] * 0.875);
  if (best.kb !== undefined) out.kb = best.kb;
  return { best, out };
}

function buildReport() {
  const L = [`TRAINING LOG, exported ${new Date().toISOString().slice(0, 10)}`,
    `Cycle ${S.cycle} working weights: dumbbell press ${S.weights.db} kg, pull-ups +${S.weights.pu} kg, hack squats ${S.weights.hs} kg, kettlebell ${S.weights.kb} kg`,
    'Format: weight x reps @RPE', ''];
  const all = loggedSessions();
  if (!all.length) L.push('No sets logged yet.');
  for (const x of all) {
    const sess = buildSession(x.week, x.day);
    const sets = doneSets(x);
    const rpes = sets.map((s) => num(s.rpe)).filter((v) => v !== null);
    const avg = rpes.length ? `, avg RPE ${(rpes.reduce((a, b) => a + b, 0) / rpes.length).toFixed(1)}` : '';
    L.push(`C${x.cycle} W${x.week} ${x.day} | ${sess.title} | ${x.e.date || 'no date'} | ${sets.length}/${sess.sets.length} sets${avg}${x.e.finished ? '' : ' | not finished'}`);
    for (const k of Object.keys(EX)) {
      const mine = sets.filter((s) => s.ex === k);
      if (!mine.length) continue;
      const planned = sess.sets.filter((s) => s.ex === k);
      const reps = mine.reduce((a, s) => a + (num(s.r) || 0), 0);
      L.push(`  ${EX[k].name}: ${mine.map((s) => `${EX[k].plus ? '+' : ''}${s.w}x${s.r}${s.rpe !== '' ? '@' + s.rpe : ''}`).join(', ')} | ${reps} of ${planned.reduce((a, s) => a + s.reps, 0)} planned reps`);
    }
    if (x.e.notes.trim()) L.push(`  Notes: ${x.e.notes.trim().replace(/\s+/g, ' ')}`);
    L.push('');
  }
  return L.join('\n').trim();
}

function vResults() {
  const cur = loggedSessions().filter((x) => x.cycle === S.cycle);
  const finished = cur.filter((x) => x.e.finished).length;
  const sets = cur.flatMap((x) => doneSets(x).map((s) => ({ ...s, week: x.week })));
  const rp = sets.map((s) => num(s.rpe)).filter((v) => v !== null);
  const avg = (a) => (a.length ? (a.reduce((p, c) => p + c, 0) / a.length).toFixed(1) : '–');

  const lifts = ['db', 'pu', 'hs', 'kb'].map((k) => {
    const rows = [];
    for (let w = 1; w <= 8; w++) {
      const m = sets.filter((s) => s.ex === k && s.week === w);
      if (!m.length) continue;
      const r = m.map((s) => num(s.rpe)).filter((v) => v !== null);
      const top = Math.max(...m.map((s) => num(s.w) ?? 0));
      const a = avg(r);
      rows.push(`<tr><td>Week ${w}</td><td>${fmtW(k, top)}</td><td>${m.reduce((p, s) => p + (num(s.r) || 0), 0)}</td><td class="${a >= 8.5 ? 'rpe-hi' : ''}">${a}</td></tr>`);
    }
    return rows.length ? `<section class="card"><div class="block-title"><span>${EX[k].name}</span></div>
      <table><tr><th></th><th>Top weight</th><th>Reps</th><th>Avg RPE</th></tr>${rows.join('')}</table></section>` : '';
  }).join('');

  const nw = nextWeights();
  const next = nw ? `<h2>Next cycle</h2><section class="card">
      <p class="small muted">From your week-8 test: 87.5% of the best clean 5, rounded to 2.5 kg.</p>
      <table style="margin-top:8px"><tr><th></th><th>Now</th><th>Next</th></tr>
      ${['db', 'pu', 'hs', 'kb'].map((k) => `<tr><td>${EX[k].name}</td><td>${fmtW(k, S.weights[k])}</td><td><b>${fmtW(k, nw.out[k])}</b></td></tr>`).join('')}</table>
      <button class="btn" style="margin:12px 0 0" data-act="next-cycle">Start cycle ${S.cycle + 1} with these</button></section>` : '';

  return `
    <h1>Results</h1><p class="muted">Cycle ${S.cycle}</p>
    <h2>Overview</h2>
    <section class="card stat">
      <div><strong>${finished}<span style="display:inline;font-size:14px"> / 32</span></strong><span>sessions</span></div>
      <div><strong>${sets.length}</strong><span>sets logged</span></div>
      <div><strong>${avg(rp)}</strong><span>avg RPE</span></div>
    </section>
    <h2>Send for analysis</h2>
    <section class="card">
      <p class="small muted">Copies a text summary of every logged set. Paste it into the chat to get it analysed.</p>
      <button class="btn" style="margin-top:12px" data-act="copy">Copy results</button>
      <button class="btn ghost" style="margin:0" data-act="share">Share…</button>
      <details style="margin-top:10px"><summary class="small muted">Preview</summary><pre>${esc(buildReport())}</pre></details>
    </section>
    ${next}
    <h2>By lift</h2>
    ${lifts || '<section class="card"><p class="muted">Tick sets in Workout and they show up here.</p></section>'}`;
}

function vSettings() {
  const f = (group, k, label, sub) => `<div class="field"><label>${label}${sub ? `<span>${sub}</span>` : ''}</label>
    <input inputmode="decimal" data-set="${group}" data-k="${k}" value="${S[group][k]}"></div>`;
  return `
    <h1>Settings</h1><p class="muted">Saved on this phone only</p>
    <h2>Working weights, kg</h2>
    <section class="card">
      ${f('weights', 'db', 'Dumbbell press', 'per hand')}${f('weights', 'pu', 'Pull-ups', 'added weight')}
      ${f('weights', 'hs', 'Hack squats')}${f('weights', 'kb', 'Kettlebell', 'press, front squats, swings')}
    </section>
    <h2>Rest timer, seconds</h2>
    <section class="card">
      ${f('rest', 'short', 'Light set', 'sets of 1–4 reps')}${f('rest', 'medium', 'Heavy set', 'sets of 5–6 reps')}
      ${f('rest', 'long', 'Between rounds')}${f('rest', 'test', 'Max test')}
      <div class="field"><label>Sound at zero</label><button class="btn ghost" style="margin:0;height:40px" data-act="sound">${S.sound ? 'On' : 'Off'}</button></div>
    </section>
    <h2>Backup</h2>
    <button class="btn ghost" data-act="export">Download backup file</button>
    <button class="btn ghost" data-act="import">Restore from backup</button>
    <input type="file" id="file" accept="application/json" hidden>
    <button class="btn danger" data-act="reset">Erase everything</button>`;
}

/* ---------- timer ---------- */

function startTimer(sec, label) {
  S.timer = { end: Date.now() + sec * 1000, total: sec, label };
  save(); tick();
}
function beep() {
  if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
  if (!S.sound || !audio) return;
  [0, 0.25, 0.5].forEach((t) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.25, audio.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.18);
    o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.2);
  });
}
function tick() {
  const bar = $('#timerbar'), t = S.timer;
  let left = 0, over = false;
  if (t) {
    left = Math.ceil((t.end - Date.now()) / 1000);
    over = left <= 0;
    if (over && lastBeepEnd !== t.end) { lastBeepEnd = t.end; if (left > -3) beep(); }
    if (left < -20) { S.timer = null; save(); }
  }
  const run = !!S.timer;
  bar.hidden = !run || S.tab === 'timer';
  bar.classList.toggle('over', over);
  const text = !run ? '0:00' : over ? 'Go' : mmss(left);
  const frac = run && !over ? left / t.total : 0;
  $('#tb-time').textContent = text;
  $('#tb-label').textContent = run ? t.label : 'Rest';
  $('#tb-progress').style.width = `${Math.min(1, frac) * 100}%`;
  const ring = $('#ring');
  if (ring) {
    const c = 2 * Math.PI * 54;
    ring.style.strokeDashoffset = c * (1 - Math.min(1, frac));
    $('#t-time').textContent = text;
    $('#t-label').textContent = run ? t.label : 'Ready';
  }
}
setInterval(tick, 250);

/* ---------- events ---------- */

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2200);
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
  toast('Copied. Paste it into the chat');
}

const actions = {
  tab(el) { S.tab = el.dataset.tab; save(); render(); window.scrollTo(0, 0); },
  prev() { step(-1); },
  next() { step(1); },
  open(el) { S.cur = { week: +el.dataset.week, day: el.dataset.day }; S.tab = 'workout'; save(); render(); window.scrollTo(0, 0); },
  check(el) {
    const row = el.closest('.set'), i = +row.dataset.i;
    const { week, day } = S.cur, sess = buildSession(week, day), e = entry(sid(week, day), true);
    const v = setVal(sess, e, i);
    v.w = num(row.querySelector('[data-f=w]').value) ?? '';
    v.r = num(row.querySelector('[data-f=r]').value) ?? '';
    v.rpe = row.querySelector('[data-f=rpe]').value;
    v.done = !v.done;
    e.sets[i] = v;
    if (v.done && !e.date) e.date = new Date().toISOString().slice(0, 10);
    save();
    row.classList.toggle('done', v.done);
    const done = doneCount(sess, e), nextI = sess.sets.find((s) => !e.sets[s.i]?.done)?.i;
    document.querySelectorAll('.set').forEach((r) => r.classList.toggle('next', +r.dataset.i === nextI));
    $('#prog').style.width = `${(done / sess.sets.length) * 100}%`;
    $('#progtxt').textContent = `${done} of ${sess.sets.length} sets`;
    if (v.done && done < sess.sets.length) startTimer(S.rest[sess.sets[i].rest], REST_LABEL[sess.sets[i].rest]);
    else if (v.done) toast('All sets done. Finish the session below');
  },
  finish() {
    const { week, day } = S.cur, e = entry(sid(week, day), true);
    if (!e.finished) { e.finished = true; e.date = e.date || new Date().toISOString().slice(0, 10); toast('Session saved'); }
    S.timer = null; save();
    if (week === 8 && day === 'Fri') { S.tab = 'results'; save(); render(); window.scrollTo(0, 0); } else step(1);
  },
  'timer-start'(el) { startTimer(S.rest[el.dataset.kind], REST_LABEL[el.dataset.kind]); },
  'timer-add'(el) {
    if (!S.timer) return;
    const d = +el.dataset.sec * 1000;
    S.timer.end = Math.max(Date.now(), S.timer.end + d);
    S.timer.total = Math.max(1, S.timer.total + d / 1000);
    save(); tick();
  },
  'timer-stop'() { S.timer = null; save(); tick(); },
  copy() { copyText(buildReport()); },
  share() {
    const text = buildReport();
    if (navigator.share) navigator.share({ title: 'Training log', text }).catch(() => {});
    else copyText(text);
  },
  'next-cycle'() {
    const nw = nextWeights();
    if (!nw || !confirm(`Start cycle ${S.cycle + 1} with the new weights? Your old log is kept.`)) return;
    S.weights = nw.out; S.cycle += 1; S.cur = { week: 1, day: 'Mon' }; S.tab = 'workout';
    save(); render();
  },
  sound() { S.sound = !S.sound; save(); render(); },
  export() { download(`ladder-log-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(S, null, 2), 'application/json'); },
  import() { $('#file').click(); },
  reset() {
    if (!confirm('Erase all logged sets and settings on this phone?')) return;
    localStorage.removeItem(KEY); S = load(); S.tab = 'settings'; render();
  },
};

document.addEventListener('click', (ev) => {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* no audio */ } }
  const el = ev.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el);
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.id === 'file' && el.files[0]) {
    el.files[0].text().then((t) => {
      const data = JSON.parse(t);
      if (!data || typeof data.log !== 'object') throw new Error('bad file');
      localStorage.setItem(KEY, JSON.stringify(data)); S = load(); S.tab = 'results'; render(); toast('Backup restored');
    }).catch(() => toast('That file is not a backup'));
    return;
  }
  if (el.dataset.set) {
    const v = num(el.value);
    if (v === null || v < 0) { el.value = S[el.dataset.set][el.dataset.k]; return; }
    S[el.dataset.set][el.dataset.k] = v; save();
    return;
  }
  if (el.dataset.f === 'notes') { entry(sid(S.cur.week, S.cur.day), true).notes = el.value; save(); return; }
  const row = el.closest('.set');
  if (row && el.dataset.f) {
    const i = +row.dataset.i, { week, day } = S.cur;
    const sess = buildSession(week, day), e = entry(sid(week, day), true);
    const v = setVal(sess, e, i);
    v[el.dataset.f] = el.dataset.f === 'rpe' ? el.value : (num(el.value) ?? '');
    e.sets[i] = v; save();
    if (el.dataset.f === 'rpe') el.classList.toggle('empty', el.value === '');
  }
});

document.addEventListener('visibilitychange', tick);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
render();
