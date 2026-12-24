/* 1RM, DOTS, ligas, progresión y estadísticas. Todo en kg. */
window.Ranks = (() => {
  'use strict';
  const LEAGUES = [['Hierro', '#7d858c'], ['Bronce', '#c07a45'], ['Plata', '#c9d2d9'], ['Oro', '#f5c518'],
    ['Platino', '#7fe0d8'], ['Esmeralda', '#35d07f'], ['Diamante', '#62a8ff'], ['Campeón', '#c56cff'], ['Leyenda', '#ff5a3d']];

  // Múltiplos del peso corporal (hombre) donde empieza cada liga. Orientativos, no federativos.
  const STD = {
    sq: [.5, .75, 1, 1.25, 1.5, 1.75, 2.1, 2.45, 2.8],
    bp: [.35, .55, .75, 1, 1.2, 1.4, 1.65, 1.9, 2.2],
    dl: [.75, 1, 1.25, 1.5, 1.8, 2.15, 2.5, 2.85, 3.25],
    ohp: [.2, .35, .5, .6, .72, .85, 1, 1.2, 1.4],
    row_bar: [.35, .5, .7, .9, 1.05, 1.25, 1.45, 1.65, 1.9],
    rdl: [.5, .75, 1, 1.25, 1.5, 1.8, 2.1, 2.45, 2.8],
    hip_thrust: [.5, .8, 1.1, 1.5, 1.9, 2.3, 2.75, 3.2, 3.7],
    pullup: [.7, .9, 1.05, 1.2, 1.35, 1.5, 1.65, 1.85, 2.1],
    dip: [.8, 1, 1.15, 1.3, 1.5, 1.7, 1.9, 2.15, 2.4]
  };
  const DOTS_MARKS = [100, 150, 200, 250, 300, 350, 400, 450, 500];
  const DOTS = {
    m: { c: [-0.000001093, 0.0007391293, -0.1918759221, 24.0900756, -307.75076], max: 210 },
    f: { c: [-0.0000010706, 0.0005158568, -0.1126655495, 13.6175032, -57.96288], max: 150 }
  };

  const epley = (w, r) => w > 0 && r > 0 ? (r === 1 ? w : w * (1 + Math.min(r, 12) / 30)) : 0;
  const unreliable = r => r > 12;
  function dots(total, bw, sex = 'm') {
    const k = DOTS[sex] || DOTS.m;
    const x = Math.min(Math.max(bw, 40), k.max);
    const [a, b, c, d, e] = k.c;
    return total > 0 ? total * 500 / (a * x ** 4 + b * x ** 3 + c * x ** 2 + d * x + e) : 0;
  }
  // Carga real: modo «lado» duplica; en peso corporal suma tu peso.
  function load(ex, kg, bw) {
    if (ex.cat === 'corporal') return bw + kg;
    const base = +ex.base || 0;
    return ex.loadMode === 'lado' ? 2 * (kg + base) : kg + base;
  }

  const working = (s, exId) => s.exercises.filter(e => e.exId === exId)
    .flatMap(e => e.sets).filter(x => x.done && x.type !== 'W' && x.reps > 0);

  function history(db, ex) {
    return db.sessions.map(s => {
      const sets = working(s, ex.id);
      const loads = sets.map(x => load(ex, x.kg, db.profile.bodyweight));
      const rpes = sets.map(x => x.rpe).filter(Boolean);
      return sets.length ? {
        date: s.date,
        max: Math.max(...loads),
        '1rm': Math.max(...sets.map((x, i) => epley(loads[i], x.reps))),
        volume: sets.reduce((t, x, i) => t + loads[i] * x.reps, 0),
        rpe: rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null
      } : null;
    }).filter(Boolean);
  }
  const best = (db, ex) => Math.max(0, ...history(db, ex).map(h => h['1rm']));

  function rankFrom(value, marks, unit = 'kg de 1RM est.') {
    const steps = [];
    marks.forEach((from, i) => {
      const to = marks[i + 1] ?? from * 1.12;
      for (let d = 0; d < 3; d++) steps.push(from + (to - from) * d / 3);
    });
    const index = steps.filter(v => value >= v - 1e-9).length - 1;
    const label = i => `${LEAGUES[Math.floor(i / 3)][0]} ${['III', 'II', 'I'][i % 3]}`;
    const next = steps[index + 1] ?? null;
    const from = index < 0 ? 0 : steps[index];
    const need = next === null ? 0 : Math.ceil((next - value) * 2) / 2;
    return {
      index, value, next, need,
      name: index < 0 ? 'Sin rango' : label(index),
      color: index < 0 ? '#4a5258' : LEAGUES[Math.floor(index / 3)][1],
      progress: next === null ? 1 : Math.max(0, Math.min(1, (value - from) / (next - from))),
      text: next === null ? 'Rango máximo alcanzado'
        : `Te faltan ${need.toLocaleString('es-ES')} ${unit} para subir a ${label(index + 1)}`
    };
  }

  const validThresholds = a => Array.isArray(a) && a.length === 9 && a.every((v, i) => v > 0 && (!i || v > a[i - 1]));

  // relative => estándar por peso corporal; resto => maestría (editable o desde tu marca inicial).
  function exerciseRank(db, ex) {
    const rows = history(db, ex);
    const value = Math.max(0, ...rows.map(h => h['1rm']));
    if (ex.relative) {
      const ratios = STD[ex.id] || STD[ex.lift] || (ex.id === 'sq_pause' ? STD.sq : null);
      if (ratios) {
        const f = db.profile.sex === 'f' ? (ex.lift === 'bp' || ex.id === 'ohp' ? .6 : .72) : 1;
        const marks = ratios.map(r => r * f * db.profile.bodyweight);
        return { kind: 'competitivo', label: 'Rango Competitivo (estándar relativo)', marks, ...rankFrom(value, marks) };
      }
    }
    const custom = db.settings.thresholds[ex.id];
    const first = rows[0]?.['1rm'] || 0;
    const marks = validThresholds(custom) ? custom
      : first ? [.8, .9, 1, 1.1, 1.2, 1.3, 1.45, 1.6, 1.8].map(m => first * m) : null;
    const base = { kind: 'maestria', label: 'Maestría de Máquina', custom: validThresholds(custom), marks };
    return marks ? { ...base, ...rankFrom(value, marks) }
      : { ...base, index: -1, value: 0, progress: 0, name: 'Sin rango', color: '#4a5258', text: 'Registra una serie para fijar tu marca inicial' };
  }

  function sbd(db) {
    const all = window.FORGE_DATA.catalog(db);
    const lift = k => Math.max(0, ...all.filter(e => e.lift === k).map(e => best(db, e)));
    const out = { sq: lift('sq'), bp: lift('bp'), dl: lift('dl') };
    out.total = out.sq + out.bp + out.dl;
    out.complete = !!(out.sq && out.bp && out.dl);
    out.dots = dots(out.total, db.profile.bodyweight, db.profile.sex);
    out.rank = rankFrom(out.complete ? out.dots : 0, DOTS_MARKS, 'puntos DOTS');
    return out;
  }

  function badge(index) {
    const tier = index < 0 ? -1 : Math.floor(index / 3);
    const color = tier < 0 ? '#4a5258' : LEAGUES[tier][1];
    const pips = index < 0 ? 0 : index % 3 + 1;
    const marks = Array.from({ length: pips }, (_, i) => `<circle cx="${32 + (i - (pips - 1) / 2) * 10}" cy="46" r="3.5" fill="${color}"/>`).join('');
    const core = tier === 8 ? 'M32 12l5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1z'
      : tier >= 5 ? 'M32 14l12 12-12 14-12-14z' : 'M22 20h20l-4 14h-12z';
    return `<svg class="league" viewBox="0 0 64 64" role="img" aria-label="Insignia ${tier < 0 ? 'sin rango' : LEAGUES[tier][0]}"><path d="M32 3l26 13v26L32 61 6 42V16z" fill="#111517" stroke="${color}" stroke-width="4"/><path d="${core}" fill="${color}"/>${marks}</svg>`;
  }

  function suggest(ex, sets, [min, max], { deload = false, increment = 2.5 } = {}) {
    const w = sets.filter(s => s.type !== 'W' && s.reps > 0);
    if (!w.length) return null;
    const kg = Math.max(...w.map(s => s.kg));
    const top = w.filter(s => s.kg === kg);
    const reps = Math.min(...top.map(s => s.reps));
    const step = ex.main ? increment : 1.25;
    if (deload) {
      const light = Math.round(kg * .85 / step) * step;
      return { kg: light, reps: min, text: `Descarga: ${light} kg × ${min} a RPE 6–7` };
    }
    if (!top.every(s => s.rpe > 0 && s.rpe <= 8) || reps < min) return { kg, reps: Math.max(reps, min), text: `Consolida ${kg} kg` };
    return reps >= max ? { kg: kg + step, reps: min, text: `Sube a ${kg + step} kg × ${min}` }
      : { kg, reps: reps + 1, text: `Mismo peso, busca ${reps + 1} reps` };
  }

  // past: series anteriores del ejercicio (historial + sesión actual).
  function prs(ex, past, set, bw) {
    if (set.type === 'W' || !set.reps || !past.length) return [];
    const m = s => { const l = load(ex, s.kg, bw); return [l, epley(l, s.reps), l * s.reps]; };
    const now = m(set), old = past.map(m);
    return ['Peso', '1RM', 'Volumen'].filter((_, i) => now[i] > Math.max(...old.map(o => o[i])) + 1e-9);
  }

  const monday = date => {
    const d = new Date(date);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return d;
  };
  function weeks(db) {
    const map = new Map();
    db.sessions.forEach(s => {
      const k = window.Store.day(monday(s.date));
      map.set(k, (map.get(k) || new Set()).add(window.Store.day(new Date(s.date))));
    });
    const ok = k => (map.get(k)?.size || 0) >= db.settings.weeklyGoal;
    let record = 0, run = 0, streak = 0;
    const now = monday(new Date());
    const keys = [...map.keys()].sort();
    for (let d = keys.length ? new Date(`${keys[0]}T12:00`) : now; d <= now; d.setDate(d.getDate() + 7)) {
      const k = window.Store.day(d);
      run = ok(k) ? run + 1 : 0;
      record = Math.max(record, run);
      if (ok(k) || k !== window.Store.day(now)) streak = run; // la semana en curso no rompe la racha
    }
    return { thisWeek: map.get(window.Store.day(now))?.size || 0, streak, record };
  }

  // Series efectivas: principal 1, secundario 0,5.
  function muscleSets(db, days = 7, from = 0) {
    const all = new Map(window.FORGE_DATA.catalog(db).map(e => [e.id, e]));
    const out = Object.fromEntries(Object.keys(window.FORGE_DATA.MUSCLES).map(k => [k, 0]));
    const today = new Date().setHours(0, 0, 0, 0);
    db.sessions.forEach(s => {
      const age = Math.round((today - new Date(s.date).setHours(0, 0, 0, 0)) / 864e5);
      if (age < from || age >= days) return;
      s.exercises.forEach(e => {
        const ex = all.get(e.exId);
        if (!ex) return;
        const own = e.sets.filter(x => x.done && x.type !== 'W' && x.reps > 0).length;
        if (!own) return;
        out[ex.muscle] += own;
        ex.secondary.forEach(m => { out[m] += own * .5; });
      });
    });
    return out;
  }

  function stats(db) {
    const all = window.FORGE_DATA.catalog(db);
    let count = 0, volume = 0;
    all.forEach(ex => {
      const past = [];
      db.sessions.forEach(s => {
        const sets = working(s, ex.id), before = past.length;
        sets.forEach(x => {
          if (before && prs(ex, past, x, db.profile.bodyweight).length) count++;
          past.push(x);
          volume += load(ex, x.kg, db.profile.bodyweight) * x.reps;
        });
      });
    });
    const total = sbd(db);
    return {
      sbd: total.complete ? total.total : 0, sessions: db.sessions.length, prs: count, volume,
      perfectWeeks: weeks(db).record, deloads: db.sessions.filter(s => s.deload).length,
      checkins: Object.keys(db.joints).length, weighIns: db.bodyLog.length
    };
  }

  return { LEAGUES, epley, unreliable, dots, load, history, best, rankFrom, validThresholds, exerciseRank, sbd, badge, suggest, prs, weeks, muscleSets, stats };
})();
