'use strict';

const KEY = 'ladder-log-v1';
const HEAVY = [2, 3, 2, 3, 3, 4, 2];
const LIGHT = [2, 2, 2, 3, 1, 3, 1];
const DAYS = ['Mon', 'Tue', 'Thu', 'Fri'];
const EX = {
  db: { wk: 'db' },
  pu: { wk: 'pu', plus: true },
  hs: { wk: 'hs' },
  kb: { wk: 'kb', arm: true },
  fs: { wk: 'kb' },
  sw: { wk: 'kb' },
};
const DEFAULTS = {
  cycle: 1,
  weights: { db: 22.5, pu: 20, hs: 85, kb: 16 },
  rest: { short: 60, medium: 90, long: 150, test: 180 },
  cur: { week: 1, day: 'Mon' },
  log: {},
  timer: null,
  sound: true,
  lang: null,
  tab: 'workout',
};

let S = load();
let audio = null;
let lastBeepEnd = 0;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...DEFAULTS, ...raw, weights: { ...DEFAULTS.weights, ...raw.weights }, rest: { ...DEFAULTS.rest, ...raw.rest }, cur: { ...DEFAULTS.cur, ...raw.cur } };
    if ((raw.v || 1) < 2) reorderUpperLogs(s.log);
    s.v = 2;
    return s;
  } catch { return { ...structuredClone(DEFAULTS), v: 2 }; }
}
// Upper-day sets used to alternate press and pull-up at each ladder step. Sets are stored by position,
// so logs saved in that order are moved to the one-exercise-at-a-time order.
function reorderUpperLogs(log) {
  for (const [id, e] of Object.entries(log || {})) {
    const m = id.match(/^c\d+-w(\d+)-(Mon|Thu)$/);
    if (!m || !e || !e.sets) continue;
    const week = +m[1], heavy = m[2] === 'Mon';
    if (week === 8 && heavy) continue;
    const rounds = week === 8 ? 2 : (heavy ? HEAVY : LIGHT)[week - 1];
    const steps = heavy ? 3 : 2, main = rounds * steps * 2;
    const moved = {};
    for (const [k, v] of Object.entries(e.sets)) {
      const i = +k;
      if (i >= main) { moved[i] = v; continue; }
      const pos = Math.floor(i / 2);
      moved[i % 2 ? rounds * steps + pos : pos] = v;
    }
    e.sets = moved;
  }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

/* ---------- language ---------- */

// Until the user picks one, follow the phone's language list.
function lang() {
  if (S.lang && I18N[S.lang]) return S.lang;
  for (const l of navigator.languages || [navigator.language || 'en']) {
    const code = l.toLowerCase().split('-')[0];
    if (I18N[code]) return code;
  }
  return 'en';
}
function t(key, v = {}) {
  const l = lang();
  let e = I18N[l][key] ?? I18N.en[key] ?? key;
  if (typeof e === 'object') e = e[new Intl.PluralRules(l).select(v.n)] ?? e.other;
  return e.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}
const exName = (k) => t(`ex.${k}`);

const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r25 = (x) => Math.round(x / 2.5) * 2.5;
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmtW = (ex, w) => (w === null || w === '' ? '–' : `${EX[ex].plus ? '+' : ''}${w} ${t('kg')}`);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const sid = (week, day, cycle = S.cycle) => `c${cycle}-w${week}-${day}`;

/* ---------- plan ---------- */

function buildSession(week, day, weights = S.weights) {
  const heavy = day === 'Mon' || day === 'Tue';
  const upper = day === 'Mon' || day === 'Thu';
  const part = upper ? 'upper' : 'lower';
  const blocks = [];
  const set = (ex, reps, rest, extra = {}) => ({ ex, reps, rest, w: weights[EX[ex].wk], ...extra });
  let title, summary, rounds = 0;
  const isTest = week === 8 && heavy;

  if (isTest) {
    title = t(`title.${part}.test`);
    summary = t('sum.test');
    const test = (ex, steps, reps = 5) => blocks.push({
      title: t('blk.test', { name: exName(ex) }),
      hint: t(reps === 5 ? 'blk.test5' : 'blk.testArm'),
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
    rounds = week === 8 ? 2 : (heavy ? HEAVY : LIGHT)[week - 1];
    const ladder = heavy ? [2, 4, 6] : [2, 4];
    const kind = week === 8 ? 'easy' : heavy ? 'heavy' : 'light';
    title = t(`title.${part}.${kind}`) + (week === 7 ? t('title.deload') : '');
    summary = t('sum.rounds', { n: rounds, l: ladder.join('-') });
    const restFor = (reps, last) => (last ? 'long' : reps >= 6 ? 'medium' : 'short');

    // One exercise at a time: every round of it is finished before the next exercise starts.
    const ladders = (ex, steps, n, hint, lastRest = 'long') => {
      for (let r = 1; r <= n; r++) {
        blocks.push({
          title: t('blk.exRound', { name: exName(ex), n: r }), hint,
          sets: steps.map((reps, i) => set(ex, reps, i === steps.length - 1 ? lastRest : restFor(reps, false))),
        });
      }
    };
    const ladderHint = t('blk.ladder', { l: ladder.join('-') });
    if (upper) {
      ladders('db', ladder, rounds, ladderHint);
      ladders('pu', ladder, rounds, ladderHint);
      ladders('kb', heavy ? [1, 2, 3] : [1, 2], heavy && week < 8 ? rounds + 1 : rounds, t('blk.kbHint'), 'medium');
    } else {
      ladders('hs', ladder, rounds, ladderHint);
    }
    if (!upper && week < 8) {
      if (day === 'Tue') blocks.push({ title: t('blk.fs'), hint: t('blk.fsHint'), sets: [1, 2, 3].map(() => set('fs', 5, 'medium')) });
      else blocks.push({ title: t('blk.sw'), hint: t('blk.swHint'), sets: [1, 2, 3, 4, 5].map(() => set('sw', 10, 'short')) });
    }
  }
  const sets = blocks.flatMap((b) => b.sets);
  sets.forEach((s, i) => { s.i = i; });
  return { week, day, title, summary, upper, heavy, isTest, rounds, blocks, sets };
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
  document.documentElement.lang = lang();
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  $('#view').innerHTML = { workout: vWorkout, plan: vPlan, timer: vTimer, results: vResults, settings: vSettings }[S.tab]();
  tick();
}
const li = (...keys) => keys.map((k) => `<li>${Array.isArray(k) ? t(k[0], k[1]) : t(k)}</li>`).join('');

function warmup(sess) {
  const w = S.weights;
  if (sess.upper) return li('wu.cardio', 'wu.circuit', 'wu.hang',
    ['wu.db', { a: r25(w.db * 0.5), b: r25(w.db * 0.75) }], ['wu.pu', { a: r25(w.pu * 0.5) }], 'wu.kb');
  return li('wu.cardio', 'wu.circuit', ['wu.hs', { a: r25(w.hs * 0.5), b: r25(w.hs * 0.7), c: r25(w.hs * 0.85) }]);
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
      <div class="cols"><span>${t('col.set')}</span><span>${t('kg')}</span><span>${t('col.reps')}</span><span>RPE</span><span></span></div>
      ${b.sets.map((s) => {
        const v = setVal(sess, e, s.i);
        const sub = t('set.sub', { reps: t('set.reps', { n: s.reps }), arm: EX[s.ex].arm ? t('set.arm') : '', time: mmss(S.rest[s.rest]) });
        return `<div class="set ${v.done ? 'done' : ''} ${s.i === nextI ? 'next' : ''}" data-i="${s.i}">
          <div class="name">${exName(s.ex)}<span>${sub}</span></div>
          <input inputmode="decimal" data-f="w" value="${esc(v.w ?? '')}" aria-label="${t('a.weight')}">
          <input inputmode="numeric" data-f="r" value="${esc(v.r ?? '')}" aria-label="${t('col.reps')}">
          <select data-f="rpe" class="${v.rpe === '' ? 'empty' : ''}" aria-label="RPE">${rpeOptions(v.rpe)}</select>
          <button class="check" data-act="check" aria-label="${t('a.done')}">✓</button>
        </div>`;
      }).join('')}
    </section>`).join('');

  return `
    <div class="head">
      <button class="iconbtn" data-act="prev" ${idx === 0 ? 'disabled' : ''} aria-label="${t('a.prev')}">‹</button>
      <div class="grow"><div class="eyebrow">${t('wk.eyebrow', { week, day: t(`day.${day}`) }).toUpperCase()}</div><h1>${sess.title}</h1></div>
      <button class="iconbtn" data-act="next" ${idx === 31 ? 'disabled' : ''} aria-label="${t('a.next')}">›</button>
    </div>
    <section class="card">
      <p>${sess.summary}</p>
      <div class="chips">${used.map((k) => `<span class="chip">${exName(k)} <b>${fmtW(k, S.weights[EX[k].wk])}</b></span>`).join('')}</div>
      <div class="bar"><i id="prog" style="width:${(done / sess.sets.length) * 100}%"></i></div>
      <p class="muted small" style="margin-top:8px"><span id="progtxt">${t('wk.progress', { d: done, n: sess.sets.length })}</span>${e.finished ? ' · ' + t('wk.finishedOn', { date: esc(e.date || '') }) : ''}</p>
    </section>
    <details class="card"><summary>${t('wk.warmup')}</summary><ul>${warmup(sess)}</ul></details>
    <details class="card"><summary>${t('wk.stop')}</summary><ul>${li('stop.1', 'stop.2', 'stop.3', 'stop.4')}</ul></details>
    ${blocks}
    <section class="card">
      <div class="block-title"><span>${t('wk.notes')}</span><span class="muted small">${t('wk.notesHint')}</span></div>
      <textarea data-f="notes" placeholder="${t('wk.optional')}">${esc(e.notes)}</textarea>
    </section>
    <button class="btn" data-act="finish">${t(e.finished ? 'wk.finished' : 'wk.finish')}</button>`;
}

function vPlan() {
  const rows = [];
  for (let w = 1; w <= 8; w++) {
    rows.push(`<div class="week"><span class="wl">${t('plan.week', { n: w })}</span>${DAYS.map((d) => {
      const s = buildSession(w, d);
      const cur = S.cur.week === w && S.cur.day === d ? 'cur' : '';
      const label = s.isTest ? t('plan.test') : `${s.rounds} × ${s.heavy ? '2-4-6' : '2-4'}`;
      return `<button class="cell ${status(w, d)} ${cur}" data-act="open" data-week="${w}" data-day="${d}"><b>${t(`day.${d}`)}</b>${label}</button>`;
    }).join('')}</div>`);
  }
  const w = S.weights;
  const kg = t('kg');
  return `
    <h1>${t('nav.plan')}</h1><p class="muted">${t('plan.sub', { c: S.cycle })}</p>
    <h2>${t('plan.sessions')}</h2>${rows.join('')}
    <p class="muted small" style="margin:10px 4px">${t('plan.legend')}</p>
    <h2>${t('plan.weights')}</h2>
    <section class="card"><table>
      <tr><td>${exName('db')}</td><td>${w.db} ${kg}</td></tr><tr><td>${exName('pu')}</td><td>+${w.pu} ${kg}</td></tr>
      <tr><td>${exName('hs')}</td><td>${w.hs} ${kg}</td></tr><tr><td>${exName('kbell')}</td><td>${w.kb} ${kg}</td></tr></table></section>
    <h2>${t('plan.how')}</h2>
    <details class="card"><summary>${t('plan.ladders')}</summary><ul>${li('lad.1', 'lad.2', 'lad.3')}</ul></details>
    <details class="card"><summary>${t('plan.progression')}</summary><ul>${li('prog.1', 'prog.2', 'prog.3', 'prog.4')}</ul></details>
    <details class="card"><summary>${t('plan.rpe')}</summary><ul>${li('rpe.1', 'rpe.2')}</ul></details>`;
}

function vTimer() {
  const c = 2 * Math.PI * 54;
  const preset = (k) => `<button class="preset" data-act="timer-start" data-kind="${k}"><strong>${mmss(S.rest[k])}</strong>${t(`rest.${k}`)}<br><span>${t(`pre.${k}`)}</span></button>`;
  return `
    <h1>${t('timer.title')}</h1><p class="muted">${t('timer.sub')}</p>
    <div class="ring">
      <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="54"/><circle class="prog" id="ring" cx="60" cy="60" r="54" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg>
      <div class="num"><strong id="t-time">0:00</strong><span class="muted" id="t-label">${t('timer.ready')}</span></div>
    </div>
    <div class="trow">
      <button class="btn ghost" data-act="timer-add" data-sec="-15">${t('timer.minus')}</button>
      <button class="btn ghost" data-act="timer-stop">${t('timer.stop')}</button>
      <button class="btn ghost" data-act="timer-add" data-sec="15">${t('timer.plus')}</button>
    </div>
    <h2>${t('timer.presets')}</h2>
    <div class="presets">${['short', 'medium', 'long', 'test'].map(preset).join('')}</div>
    <p class="muted small" style="margin:12px 4px">${t('timer.note')}</p>`;
}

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
  const L = [t('rep.title', { date: new Date().toISOString().slice(0, 10) }), t('rep.weights', { c: S.cycle, ...S.weights }), t('rep.format'), ''];
  const all = loggedSessions();
  if (!all.length) L.push(t('rep.none'));
  for (const x of all) {
    const sess = buildSession(x.week, x.day);
    const sets = doneSets(x);
    const rpes = sets.map((s) => num(s.rpe)).filter((v) => v !== null);
    const avg = rpes.length ? t('rep.avg', { v: (rpes.reduce((a, b) => a + b, 0) / rpes.length).toFixed(1) }) : '';
    L.push(`${t('rep.c')}${x.cycle} ${t('rep.w')}${x.week} ${t(`day.${x.day}`)} | ${sess.title} | ${x.e.date || t('rep.nodate')} | ${t('rep.sets', { d: sets.length, n: sess.sets.length })}${avg}${x.e.finished ? '' : t('rep.unfinished')}`);
    for (const k of Object.keys(EX)) {
      const mine = sets.filter((s) => s.ex === k);
      if (!mine.length) continue;
      const planned = sess.sets.filter((s) => s.ex === k).reduce((a, s) => a + s.reps, 0);
      const reps = mine.reduce((a, s) => a + (num(s.r) || 0), 0);
      L.push(`  ${exName(k)}: ${mine.map((s) => `${EX[k].plus ? '+' : ''}${s.w}x${s.r}${s.rpe !== '' ? '@' + s.rpe : ''}`).join(', ')} | ${t('rep.planned', { d: reps, n: planned })}`);
    }
    if (x.e.notes.trim()) L.push(`  ${t('rep.notes', { t: x.e.notes.trim().replace(/\s+/g, ' ') })}`);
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
      rows.push(`<tr><td>${t('plan.week', { n: w })}</td><td>${fmtW(k, top)}</td><td>${m.reduce((p, s) => p + (num(s.r) || 0), 0)}</td><td class="${a >= 8.5 ? 'rpe-hi' : ''}">${a}</td></tr>`);
    }
    return rows.length ? `<section class="card"><div class="block-title"><span>${exName(k)}</span></div>
      <table><tr><th></th><th>${t('res.top')}</th><th>${t('col.reps')}</th><th>${t('res.avgCol')}</th></tr>${rows.join('')}</table></section>` : '';
  }).join('');

  const nw = nextWeights();
  const next = nw ? `<h2>${t('res.next')}</h2><section class="card">
      <p class="small muted">${t('res.nextSub')}</p>
      <table style="margin-top:8px"><tr><th></th><th>${t('res.now')}</th><th>${t('res.nextCol')}</th></tr>
      ${['db', 'pu', 'hs', 'kb'].map((k) => `<tr><td>${exName(k)}</td><td>${fmtW(k, S.weights[k])}</td><td><b>${fmtW(k, nw.out[k])}</b></td></tr>`).join('')}</table>
      <button class="btn" style="margin:12px 0 0" data-act="next-cycle">${t('res.start', { c: S.cycle + 1 })}</button></section>` : '';

  return `
    <h1>${t('nav.results')}</h1><p class="muted">${t('res.cycle', { c: S.cycle })}</p>
    <h2>${t('res.overview')}</h2>
    <section class="card stat">
      <div><strong>${finished}<span style="display:inline;font-size:14px"> / 32</span></strong><span>${t('res.sessions')}</span></div>
      <div><strong>${sets.length}</strong><span>${t('res.sets')}</span></div>
      <div><strong>${avg(rp)}</strong><span>${t('res.avg')}</span></div>
    </section>
    <h2>${t('res.send')}</h2>
    <section class="card">
      <p class="small muted">${t('res.sendSub')}</p>
      <button class="btn" style="margin-top:12px" data-act="copy">${t('res.copy')}</button>
      <button class="btn ghost" style="margin:0" data-act="share">${t('res.share')}</button>
      <details style="margin-top:10px"><summary class="small muted">${t('res.preview')}</summary><pre>${esc(buildReport())}</pre></details>
    </section>
    ${next}
    <h2>${t('res.byLift')}</h2>
    ${lifts || `<section class="card"><p class="muted">${t('res.empty')}</p></section>`}`;
}

function vSettings() {
  const f = (group, k, label, sub) => `<div class="field"><label>${label}${sub ? `<span>${sub}</span>` : ''}</label>
    <input inputmode="decimal" data-set="${group}" data-k="${k}" value="${S[group][k]}"></div>`;
  const cur = lang();
  return `
    <h1>${t('nav.settings')}</h1><p class="muted">${t('set.sub2')}</p>
    <h2>${t('set.language')}</h2>
    <section class="card">
      <div class="field wide"><label>${t('set.language')}</label>
        <select id="lang">${Object.entries(LANG_NAMES).map(([c, n]) => `<option value="${c}" ${c === cur ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    </section>
    <h2>${t('set.weights')}</h2>
    <section class="card">
      ${f('weights', 'db', exName('db'), t('set.dbSub'))}${f('weights', 'pu', exName('pu'), t('set.puSub'))}
      ${f('weights', 'hs', exName('hs'))}${f('weights', 'kb', exName('kbell'), t('set.kbSub'))}
    </section>
    <h2>${t('set.rest')}</h2>
    <section class="card">
      ${['short', 'medium', 'long', 'test'].map((k) => f('rest', k, t(`rest.${k}`), k === 'long' ? '' : t(`pre.${k}`))).join('')}
      <div class="field"><label>${t('set.sound')}</label><button class="btn ghost" style="margin:0;height:40px" data-act="sound">${t(S.sound ? 'set.on' : 'set.off')}</button></div>
    </section>
    <h2>${t('set.backup')}</h2>
    <button class="btn ghost" data-act="export">${t('set.export')}</button>
    <button class="btn ghost" data-act="import">${t('set.import')}</button>
    <input type="file" id="file" accept="application/json" hidden>
    <button class="btn danger" data-act="reset">${t('set.erase')}</button>`;
}

/* ---------- timer ---------- */

// The timer stores the rest kind, not its label, so the label follows a language change.
function startTimer(kind) {
  S.timer = { end: Date.now() + S.rest[kind] * 1000, total: S.rest[kind], kind };
  save(); tick();
}
function beep() {
  if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
  if (!S.sound || !audio) return;
  [0, 0.25, 0.5].forEach((d) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.25, audio.currentTime + d);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + d + 0.18);
    o.start(audio.currentTime + d); o.stop(audio.currentTime + d + 0.2);
  });
}
function tick() {
  const bar = $('#timerbar'), tm = S.timer;
  let left = 0, over = false;
  if (tm) {
    left = Math.ceil((tm.end - Date.now()) / 1000);
    over = left <= 0;
    if (over && lastBeepEnd !== tm.end) { lastBeepEnd = tm.end; if (left > -3) beep(); }
    if (left < -20) { S.timer = null; save(); }
  }
  const run = !!S.timer;
  bar.hidden = !run || S.tab === 'timer';
  bar.classList.toggle('over', over);
  const text = !run ? '0:00' : over ? t('timer.go') : mmss(left);
  const frac = run && !over ? left / tm.total : 0;
  const label = run ? (tm.kind ? t(`rest.${tm.kind}`) : tm.label || t('timer.rest')) : null;
  $('#tb-time').textContent = text;
  $('#tb-label').textContent = label ?? t('timer.rest');
  $('#tb-progress').style.width = `${Math.min(1, frac) * 100}%`;
  const ring = $('#ring');
  if (ring) {
    const c = 2 * Math.PI * 54;
    ring.style.strokeDashoffset = c * (1 - Math.min(1, frac));
    $('#t-time').textContent = text;
    $('#t-label').textContent = label ?? t('timer.ready');
  }
}
setInterval(tick, 250);

/* ---------- events ---------- */

function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { el.hidden = true; }, 2200);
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
  toast(t('msg.copied'));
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
    $('#progtxt').textContent = t('wk.progress', { d: done, n: sess.sets.length });
    if (v.done && done < sess.sets.length) startTimer(sess.sets[i].rest);
    else if (v.done) toast(t('msg.allDone'));
  },
  finish() {
    const { week, day } = S.cur, e = entry(sid(week, day), true);
    if (!e.finished) { e.finished = true; e.date = e.date || new Date().toISOString().slice(0, 10); toast(t('msg.saved')); }
    S.timer = null; save();
    if (week === 8 && day === 'Fri') { S.tab = 'results'; save(); render(); window.scrollTo(0, 0); } else step(1);
  },
  'timer-start'(el) { startTimer(el.dataset.kind); },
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
    if (navigator.share) navigator.share({ title: t('msg.shareTitle'), text }).catch(() => {});
    else copyText(text);
  },
  'next-cycle'() {
    const nw = nextWeights();
    if (!nw || !confirm(t('msg.confirmNext', { c: S.cycle + 1 }))) return;
    S.weights = nw.out; S.cycle += 1; S.cur = { week: 1, day: 'Mon' }; S.tab = 'workout';
    save(); render();
  },
  sound() { S.sound = !S.sound; save(); render(); },
  export() { download(`ladder-log-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(S, null, 2), 'application/json'); },
  import() { $('#file').click(); },
  reset() {
    if (!confirm(t('msg.confirmErase'))) return;
    const keep = S.lang;
    localStorage.removeItem(KEY); S = load(); S.lang = keep; S.tab = 'settings'; save(); render();
  },
};

document.addEventListener('click', (ev) => {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { /* no audio */ } }
  const el = ev.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el);
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.id === 'lang') { S.lang = el.value; save(); render(); return; }
  if (el.id === 'file' && el.files[0]) {
    el.files[0].text().then((txt) => {
      const data = JSON.parse(txt);
      if (!data || typeof data.log !== 'object') throw new Error('bad file');
      localStorage.setItem(KEY, JSON.stringify(data)); S = load(); S.tab = 'results'; render(); toast(t('msg.restored'));
    }).catch(() => toast(t('msg.badFile')));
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
