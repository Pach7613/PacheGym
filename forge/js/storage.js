/* Persistencia. Única capa que toca localStorage (sustituible por Supabase/Firebase). */
window.Store = (() => {
  'use strict';
  const KEY = 'forge.db', VERSION = 1;
  let db, readOnly = false;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const day = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = v => Number.isFinite(+v) ? +v : 0;

  const defaults = () => ({
    schemaVersion: VERSION,
    settings: {
      appName: 'FORGE SBD', accent: '#f5c518', unit: 'kg', increment: 2.5, weeklyGoal: 5,
      sbdGoal: 400, barKg: 20, restMain: 210, restAccessory: 90, sound: true, vibrate: true,
      wakeLock: false, volumeRange: [10, 20], thresholds: {}
    },
    profile: { age: 20, sex: 'm', bodyweight: 76 },
    routines: [], exercises: [], overrides: {}, sessions: [],
    bodyLog: [], joints: {}, achievements: {}, active: null
  });

  function cleanSet(s) {
    return {
      type: ['W', 'TOP', 'BO', 'N', 'D', 'F'].includes(s?.type) ? s.type : 'N',
      kg: num(s?.kg), reps: num(s?.reps), rpe: num(s?.rpe), done: !!s?.done
    };
  }
  function cleanSession(s) {
    if (!isObj(s) || !Array.isArray(s.exercises) || Number.isNaN(Date.parse(s.date))) {
      throw new Error('Hay una sesión con formato no válido.');
    }
    return {
      ...s, id: String(s.id || uid()), name: String(s.name || 'Entreno'),
      durationSec: num(s.durationSec),
      exercises: s.exercises.map(e => ({
        ...e, exId: String(e?.exId || ''), notes: String(e?.notes || ''),
        sets: Array.isArray(e?.sets) ? e.sets.map(cleanSet) : []
      }))
    };
  }
  function normalize(raw) {
    if (!isObj(raw) || raw.schemaVersion !== VERSION) throw new Error('Versión de datos no compatible.');
    const base = defaults();
    const out = {
      ...base, ...raw,
      settings: { ...base.settings, ...(isObj(raw.settings) ? raw.settings : {}) },
      profile: { ...base.profile, ...(isObj(raw.profile) ? raw.profile : {}) }
    };
    for (const k of ['routines', 'exercises', 'sessions', 'bodyLog']) {
      if (!Array.isArray(out[k]) || !out[k].every(isObj)) throw new Error(`Campo no válido: ${k}`);
    }
    for (const k of ['overrides', 'joints', 'achievements']) if (!isObj(out[k])) out[k] = {};
    out.sessions = out.sessions.map(cleanSession);
    out.active = isObj(out.active) && Array.isArray(out.active.exercises) ? out.active : null;
    out.exercises.forEach(e => {
      if (e.photo && !/^data:image\/(jpeg|png|webp);base64,/.test(e.photo)) delete e.photo;
    });
    if (!/^#[0-9a-f]{6}$/i.test(out.settings.accent)) out.settings.accent = base.settings.accent;
    return out;
  }

  function save() {
    if (readOnly) { emit('forge:error', 'Modo solo lectura: tus datos guardados no se sobrescriben.'); return false; }
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
    catch { emit('forge:error', 'No se pudo guardar. Exporta un backup y libera espacio (fotos).'); return false; }
  }

  function init(defaultRoutines = []) {
    let text = null;
    try { text = localStorage.getItem(KEY); } catch { readOnly = true; }
    if (text) {
      try { db = normalize(JSON.parse(text)); return db; }
      catch {
        // Se conserva una copia del original antes de empezar de cero.
        try { localStorage.setItem(`${KEY}.corrupto.${Date.now()}`, text); }
        catch { readOnly = true; }
      }
    }
    db = defaults();
    db.routines = structuredClone(defaultRoutines);
    if (!readOnly) save();
    return db;
  }

  const get = () => db;
  function update(mutator) {
    mutator(db);
    const ok = save();
    emit('forge:change');
    return ok;
  }
  // Sin evento: se llama en cada toque durante el entreno.
  function saveActive(session) { db.active = session; return save(); }

  function upsertSession(session) {
    return update(d => {
      const clean = cleanSession(session);
      const i = d.sessions.findIndex(s => s.id === clean.id);
      if (i < 0) d.sessions.push(clean); else d.sessions[i] = clean;
      d.sessions.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    });
  }
  function finishSession(session) { db.active = null; return upsertSession(session); }
  const deleteSession = id => update(d => { d.sessions = d.sessions.filter(s => s.id !== id); });

  function lastSets(exId, before = new Date().toISOString()) {
    const limit = Date.parse(before);
    for (let i = db.sessions.length - 1; i >= 0; i--) {
      const s = db.sessions[i];
      if (Date.parse(s.date) >= limit) continue;
      const sets = s.exercises.filter(e => e.exId === exId).flatMap(e => e.sets).filter(x => x.done);
      if (sets.length) return sets;
    }
    return [];
  }

  function download(name, content, mime) {
    const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: mime }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const exportJSON = () => download(`forge-backup-${day()}.json`, JSON.stringify(db, null, 2), 'application/json');
  function importJSON(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('El archivo no es un JSON válido.'); }
    const next = normalize(data);
    const prev = db;
    db = next;
    if (!save()) { db = prev; throw new Error('No se pudo guardar el backup importado.'); }
    emit('forge:change');
  }
  function exportCSV(names = {}) {
    const cell = v => {
      let t = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
      if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    const rows = [['Fecha', 'Sesión', 'Ejercicio', 'Serie', 'Tipo', 'Kg', 'Reps', 'RPE']];
    db.sessions.forEach(s => s.exercises.forEach(e => e.sets.filter(x => x.done).forEach((x, i) =>
      rows.push([day(new Date(s.date)), s.name, names[e.exId] || e.exId, i + 1, x.type, x.kg, x.reps, x.rpe || ''])
    )));
    download(`forge-historial-${day()}.csv`,
      '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }

  /* ---------- Datos de demostración (4 semanas) ---------- */
  const PLAN = { // día JS: [nombre, rutina, [exId, kg inicial, subida/semana, series, reps, rpe]]
    1: ['Upper', 'r-upper', [['bp_pause', 80, 2.5, 4, 4, 8], ['row_cs', 60, 2.5, 3, 8, 8], ['lat_raise', 25, 1.25, 3, 14, 9], ['curl_preacher', 25, 1.25, 3, 10, 9]]],
    2: ['Lower', 'r-lower', [['sq', 105, 5, 4, 4, 8], ['pendulum', 60, 5, 3, 10, 8], ['leg_curl', 45, 2.5, 3, 12, 9], ['calf', 70, 2.5, 4, 12, 9]]],
    4: ['Push', 'r-push', [['bp_light', 72.5, 2.5, 3, 6, 7], ['pec_machine', 55, 2.5, 3, 10, 8], ['tri_cable', 25, 1.25, 3, 12, 9], ['rear_delt', 35, 1.25, 3, 15, 8]]],
    5: ['Pull', 'r-pull', [['dl', 135, 5, 3, 3, 8], ['row_cs', 60, 2.5, 3, 10, 8], ['pulldown', 60, 2.5, 3, 10, 8], ['face_pull', 25, 1.25, 3, 15, 8]]],
    6: ['Legs', 'r-legs', [['sq', 90, 2.5, 3, 5, 7], ['pendulum', 50, 5, 3, 12, 8], ['leg_ext', 55, 2.5, 3, 12, 9], ['core_cable', 30, 2.5, 3, 12, 8]]]
  };
  const TOPS = { bp_pause: [[90, 3, 8], [95, 1, 9]], sq: [[120, 2, 9]], dl: [[150, 3, 9]] };

  function loadDemo() {
    return update(d => {
      strip(d);
      const today = day();
      const start = new Date();
      start.setHours(18, 0, 0, 0);
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 28);
      for (let i = 0; i < 35; i++) {
        const date = new Date(start);
        date.setDate(start.getDate() + i);
        const key = day(date);
        if (key >= today) break;
        const week = Math.floor(i / 7);
        if (!d.bodyLog.some(b => b.date === key)) {
          d.bodyLog.push({ date: key, weight: +(75.4 + week * 0.15 + (i % 3) * 0.2).toFixed(1), waist: 79 + (i % 7 ? 0 : 0.5), demo: true });
        }
        const plan = PLAN[date.getDay()];
        if (!plan) continue;
        d.joints[key] ||= { shoulder: i % 9 === 0 ? 2 : 0, lumbar: i % 11 === 4 ? 2 : 1, demo: true };
        const [name, routineId, list] = plan;
        d.sessions.push({
          id: `demo-${key}`, date: date.toISOString(), name, routineId, demo: true,
          durationSec: 4200 + (i % 5) * 240, deload: false, notes: '',
          exercises: list.map(([exId, kg, inc, n, reps, rpe]) => {
            const sets = Array.from({ length: n }, () =>
              ({ type: 'N', kg: kg + inc * Math.min(week, 3), reps, rpe, done: true }));
            if (week >= 3 && TOPS[exId] && name !== 'Legs') {
              sets.unshift(...TOPS[exId].map(([k, r, p]) => ({ type: 'TOP', kg: k, reps: r, rpe: p, done: true })));
            }
            return { exId, notes: '', sets };
          })
        });
      }
      d.sessions.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    });
  }
  function strip(d) {
    d.sessions = d.sessions.filter(s => !s.demo);
    d.bodyLog = d.bodyLog.filter(b => !b.demo);
    for (const [k, v] of Object.entries(d.joints)) if (v.demo) delete d.joints[k];
  }
  // Los logros se recalculan desde el historial restante.
  const clearDemo = () => update(d => { strip(d); d.achievements = {}; });

  function wipe(confirmText) {
    if (confirmText !== 'BORRAR') return false;
    try { localStorage.removeItem(KEY); } catch { return false; }
    return true;
  }

  return {
    init, get, update, saveActive, upsertSession, finishSession, deleteSession, lastSets,
    uid, day, download, exportJSON, importJSON, exportCSV, loadDemo, clearDemo, wipe
  };
})();
