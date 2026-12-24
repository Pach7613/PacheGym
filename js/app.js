(() => {
'use strict';
const S = Store, F = FORGE_DATA, R = Ranks, C = Charts;
S.init(F.routines);
const $ = q => document.querySelector(q), db = () => S.get();
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n1 = v => (+v || 0).toLocaleString('es-ES', { maximumFractionDigits: 1 });
const btn = (a, t, v = '', c = '') => `<button type="button" class="btn ${c}" data-a="${a}" data-v="${esc(v)}">${t}</button>`;
const card = (t, b, c = '') => `<div class="card ${c}"><h3>${t}</h3>${b}</div>`;
const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, p * 100 || 0))}%"></i></div>`;
const field = (l, id, v, type = 'number', extra = '') => `<label class="field">${l}<input id="${id}" type="${type}" value="${esc(v)}" ${extra}></label>`;
const opts = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
const exOf = id => F.find(db(), id) || { id, name: id, muscle: 'core', cat: 'barra', secondary: [] };
const TITLES = { inicio: 'Inicio', entrenar: 'Entrenar', rutinas: 'Rutinas', progreso: 'Progreso', mas: 'Más' };
const chart = { ex: 'bp_pause', metric: '1rm', months: 0 };
let view = 'inicio', rest = null, lock = null, audio = null, card2 = null;

function toast(t, error) {
  const el = Object.assign(document.createElement('div'), { className: `toast ${error ? 'error' : ''}`, textContent: t });
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3500);
}
function modal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  if (!$('#modal').open) $('#modal').showModal();
}
const close = () => $('#modal').close();
const ask = (text, a, v) => modal('Confirmar', `<p>${esc(text)}</p>${btn(a, 'Confirmar', v, 'danger block')}`);

/* Inicio */
function nextRoutine() {
  const today = new Date().getDay();
  const trained = db().sessions.some(s => S.day(new Date(s.date)) === S.day());
  for (let i = trained ? 1 : 0; i < 8; i++) {
    const r = db().routines.find(x => x.day === (today + i) % 7);
    if (r) return r;
  }
  return db().routines[0];
}
function inicio() {
  const d = db(), w = R.weeks(d), t = R.sbd(d), r = nextRoutine(), j = d.joints[S.day()] || {};
  const log = d.bodyLog.filter(b => b.weight > 0).sort((a, b) => a.date.localeCompare(b.date));
  const last = log.slice(-7);
  const sets = Object.entries(R.muscleSets(d)).filter(x => x[1]);
  return (r ? card(`Próximo: ${esc(r.name)}`, btn('start', 'Empezar entreno', r.id, 'primary block'), 'hero') : '')
    + card('Semana', `<p>${w.thisWeek}/${d.settings.weeklyGoal} entrenos · racha ${w.streak} sem.</p>${bar(w.thisWeek / d.settings.weeklyGoal)}`)
    + card('Total SBD', `<div class="row">${R.badge(t.rank.index)}<span class="big">${n1(t.total)} kg</span></div><p>${n1(t.dots)} DOTS · ${t.rank.name} · objetivo ${d.settings.sbdGoal} kg</p>${bar(t.total / d.settings.sbdGoal)}`)
    + card('Series efectivas (7 días)', `<p>${sets.map(([m, v]) => `${F.MUSCLES[m]} ${n1(v)}`).join(' · ') || 'Sin series todavía'}</p>`)
    + card('Peso corporal', last.length ? `<p>${n1(last.at(-1).weight)} kg · media ${n1(last.reduce((a, b) => a + +b.weight, 0) / last.length)} kg</p>` : '<p class="muted">Sin registros</p>')
    + card('Articulaciones hoy (0–5)', joints(j));
}
const joints = j => ['shoulder', 'lumbar'].map(k => `<label class="field">${k === 'lumbar' ? 'Lumbar' : 'Hombro derecho'}<select data-joint="${k}">${opts([['', '—'], ...[0, 1, 2, 3, 4, 5].map(n => [String(n), n])], String(j[k] ?? ''))}</select></label>`).join('');

/* Entreno */
function newSet(type, last, reps) {
  return { type, kg: last?.kg || 0, reps: last?.reps || reps || 8, rpe: last?.rpe || 8, done: false };
}
const newEx = (exId, n = 3, reps = [8, 12], type = 'N', restType = 'acc') => {
  const prev = S.lastSets(exId);
  return { exId, reps, rest: restType, notes: '', sets: Array.from({ length: n }, (_, i) => newSet(type, prev[i] || prev.at(-1), reps[0])) };
};
function start(id) {
  if (db().active) { go('entrenar'); return toast('Ya tienes un entreno activo'); }
  const r = db().routines.find(x => x.id === id);
  S.saveActive({ id: S.uid(), date: new Date().toISOString(), name: r?.name || 'Entreno libre', routineId: r?.id, deload: false,
    exercises: (r?.items || []).map(i => newEx(i.exId, i.sets, i.reps, i.type, i.rest)) });
  go('entrenar');
}
const past = (a, i, k) => [
  ...db().sessions.flatMap(s => s.exercises.filter(e => e.exId === a.exercises[i].exId).flatMap(e => e.sets)),
  ...a.exercises[i].sets.slice(0, k)].filter(x => x.done && x.type !== 'W');
function info(a, i, k) {
  const e = a.exercises[i], x = e.sets[k], ex = exOf(e.exId), bw = db().profile.bodyweight;
  const p = S.lastSets(e.exId)[k], pr = x.done ? R.prs(ex, past(a, i, k), x, bw) : [];
  return `Previa: ${p ? `${p.kg}×${p.reps} @${p.rpe || '-'}` : '—'} · 1RM ${n1(R.epley(R.load(ex, x.kg, bw), x.reps))}`
    + (R.unreliable(x.reps) ? ' (poco fiable, +12 reps)' : '') + (a.deload && x.rpe > 7 ? ' · ⚠ RPE alto para descarga' : '')
    + (pr.length ? ` <span class="badge pr">PR ${pr.join(' · ')}</span>` : '');
}
function entrenar() {
  const d = db(), a = d.active;
  if (!a) return card('Sin sesión activa', d.routines.map(r => btn('start', esc(r.name), r.id, 'block')).join('') + btn('start', 'Entreno libre', '', 'primary block'));
  const recent = Object.entries(d.joints).filter(([k]) => Date.now() - Date.parse(k) < 4 * 864e5).map(x => x[1]);
  const sore = m => (['pecho', 'hombro', 'triceps', 'manguito'].includes(m) && recent.some(j => j.shoulder >= 2))
    || (['femoral', 'lumbar', 'cuadriceps', 'gluteo'].includes(m) && recent.some(j => j.lumbar >= 2));
  return `<div class="row between"><h2>${esc(a.name)}</h2><button type="button" class="chip" data-a="deload" aria-pressed="${!!a.deload}">Modo descarga</button></div>`
    + a.exercises.map((e, i) => {
      const ex = exOf(e.exId), tip = R.suggest(ex, S.lastSets(e.exId), e.reps || [8, 12], { deload: a.deload, increment: d.settings.increment });
      return card(esc(ex.name), `<p class="muted">${tip?.text || (a.deload ? 'Descarga: peso ligero, RPE 6–7' : 'Sin historial')}</p>${sore(ex.muscle) ? '<p class="badge">⚠ Molestia reciente en esta zona</p>' : ''}
        <input data-note="${i}" aria-label="Ajuste de máquina y notas" placeholder="Ajuste de máquina / notas" value="${esc(ex.setup || ex.notes)}">`
        + e.sets.map((x, k) => `<div class="set-row ${x.done ? 'done' : ''}"><div class="set-top"><button type="button" class="type-btn" data-a="type" data-v="${i}.${k}">${x.type}</button><span class="muted" id="i${i}-${k}">${info(a, i, k)}</span><span class="row">${btn('dup', '⧉', `${i}.${k}`)}${btn('delset', '✕', `${i}.${k}`)}</span><button type="button" class="check" data-a="done" data-v="${i}.${k}" aria-label="Serie hecha">✓</button></div>`
          + [['kg', 'Kg', ex.step || 2.5], ['reps', 'Reps', 1], ['rpe', 'RPE', .5]].map(([f, l, st]) => `<div class="stepper"><label>${l}</label><input type="number" inputmode="decimal" step="${st}" data-set="${i}.${k}.${f}" value="${x[f]}" aria-label="${l}">${btn('step', '−', `${i}.${k}.${f}.-1`)}${btn('step', '+', `${i}.${k}.${f}.1`)}</div>`).join('') + '</div>').join('')
        + `<div class="row">${btn('addset', '+ Serie', i)}${btn('up', '↑', i)}${btn('swap', 'Sustituir', i)}${btn('delex', 'Quitar', i, 'danger')}</div>`);
    }).join('')
    + btn('pick', '+ Ejercicio', '', 'block') + btn('finish', 'Finalizar entreno', '', 'primary block') + btn('discard', 'Descartar', '', 'ghost danger block');
}
function edit(fn) { const a = db().active; fn(a); S.saveActive(a); render(); }
function setValue(path, value) {
  const [i, k, f] = path.split('.'), a = db().active;
  const max = f === 'rpe' ? 10 : 999, min = f === 'rpe' ? 5 : 0;
  const v = Math.max(min, Math.min(max, +value || 0));
  a.exercises[i].sets[k][f] = v;
  S.saveActive(a);
  $(`[data-set="${path}"]`).value = v;
  $(`#i${i}-${k}`).innerHTML = info(a, +i, +k);
}
function pick(title, list, i) {
  modal(title, list.map(e => btn('choose', esc(e.name), `${i}|${e.id}`, 'block')).join(''));
}
function finish() {
  const a = db().active, before = F.catalog(db()).map(e => [e, R.exerciseRank(db(), e).index]);
  const prs = [];
  let volume = 0, sets = 0;
  a.exercises.forEach((e, i) => e.sets.forEach((x, k) => {
    if (!x.done || x.type === 'W') return;
    const ex = exOf(e.exId), p = R.prs(ex, past(a, i, k), x, db().profile.bodyweight);
    if (p.length) prs.push(`${ex.name}: ${p.join(', ')}`);
    volume += R.load(ex, x.kg, db().profile.bodyweight) * x.reps; sets++;
  }));
  const done = a.exercises.map(e => ({ ...e, sets: e.sets.filter(x => x.done) })).filter(e => e.sets.length);
  if (!done.length) return toast('Marca al menos una serie', true);
  const session = { ...a, durationSec: Math.round((Date.now() - Date.parse(a.date)) / 1000), exercises: done };
  if (!S.finishSession(session)) return;
  stopRest();
  const ranks = before.filter(([e, i]) => i >= 0 && R.exerciseRank(db(), e).index > i).map(([e]) => `${e.name}: ${R.exerciseRank(db(), e).name}`);
  const stats = R.stats(db());
  S.update(d => F.achievements.forEach(g => { if (g.test(stats)) d.achievements[g.id] ||= S.day(); }));
  card2 = { appName: db().settings.appName, title: a.name, date: a.date, durationSec: session.durationSec, volume, sets, prs, ranks, total: R.sbd(db()).total, accent: db().settings.accent };
  modal('Entreno completado', `<p>${Math.round(session.durationSec / 60)} min · ${n1(volume)} kg · ${sets} series</p><p>PRs: ${prs.map(esc).join('<br>') || 'ninguno'}</p><p>Rangos subidos: ${ranks.map(esc).join('<br>') || 'ninguno'}</p>${joints(db().joints[S.day()] || {})}${btn('png', 'Descargar tarjeta PNG', '', 'primary block')}`);
}

/* Descanso, sonido y pantalla */
function stopRest() { rest = null; $('#timer').hidden = true; }
function startRest(sec) { rest = { end: Date.now() + sec * 1000, total: sec }; $('#timer').hidden = false; tick(); }
function beep() {
  if (db().settings.sound && audio) {
    const o = audio.createOscillator(), g = audio.createGain();
    g.gain.value = .12; o.frequency.value = 880; o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + .25);
  }
  if (db().settings.vibrate) navigator.vibrate?.([200, 100, 200]);
}
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function tick() {
  const a = db().active;
  $('#session-clock').hidden = !a;
  if (a) $('#session-clock').textContent = clock(Math.floor((Date.now() - Date.parse(a.date)) / 1000));
  if (!rest) return;
  const left = Math.max(0, Math.ceil((rest.end - Date.now()) / 1000));
  $('#timer-time').textContent = clock(left);
  $('#timer-bar').value = left / rest.total * 100;
  if (!left) { beep(); stopRest(); toast('Descanso terminado'); }
}
async function wake() {
  try {
    if (db().settings.wakeLock && db().active && document.visibilityState === 'visible') {
      if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen');
    } else await lock?.release();
  } catch { toast('No se pudo mantener la pantalla encendida', true); }
}

/* Rutinas */
function rutinas() {
  return btn('rnew', '+ Nueva rutina', '', 'primary block') + db().routines.map(r => card(esc(r.name), `<p class="muted">${r.items.map(i => `${esc(exOf(i.exId).name)} ${i.sets}×${i.reps.join('–')} (${i.rest})`).join('<br>')}</p><div class="row">${btn('start', 'Empezar', r.id, 'primary')}${btn('redit', 'Editar', r.id)}${btn('copy', 'Duplicar', r.id)}${btn('rname', 'Renombrar', r.id)}${btn('rdel', 'Borrar', r.id, 'danger')}</div>`)).join('');
}

/* Ejercicios y máquinas */
const safePhoto = p => /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(p || '') ? p : '';
const choice = (l, id, list, v) => `<label class="field">${l}<select id="${id}">${opts(list, String(v))}</select></label>`;
const machines = () => card('Ejercicios y máquinas', btn('exedit', '+ Nuevo', '', 'primary block') + `<div class="list">${F.catalog(db()).map(e => `<div><span>${esc(e.name)}</span>${btn('exedit', 'Editar', e.id)}</div>`).join('')}</div>`);
function exForm(id) {
  const e = id ? exOf(id) : { name: '', muscle: 'pecho', cat: 'placas', step: 2.5, loadMode: 'total', base: 0 };
  modal(id ? 'Editar ejercicio' : 'Nuevo ejercicio', field('Nombre', 'x-name', e.name, 'text')
    + choice('Grupo muscular', 'x-muscle', Object.entries(F.MUSCLES), e.muscle) + choice('Categoría', 'x-cat', Object.entries(F.CATS), e.cat)
    + field('Salto de peso (kg)', 'x-step', e.step, 'number', 'step="0.25"') + choice('Modo de carga', 'x-loadMode', [['total', 'Total'], ['lado', 'Por lado']], e.loadMode)
    + field('Peso base (kg; por lado si aplica)', 'x-base', e.base || 0, 'number', 'step="0.25"')
    + [['brand', 'Marca'], ['setup', 'Asiento / agarre'], ['notes', 'Notas de ergonomía']].map(([k, l]) => field(l, `x-${k}`, e[k] || '', 'text')).join('')
    + (safePhoto(e.photo) ? `<img src="${e.photo}" alt="Referencia" style="max-width:100%"><label class="row">Quitar foto<input type="checkbox" id="x-nophoto"></label>` : '')
    + field('Foto de referencia', 'x-photo', '', 'file', 'accept="image/*"') + btn('exsave', 'Guardar', id || '', 'primary block')
    + (id && R.exerciseRank(db(), e).kind === 'maestria' ? btn('thr', 'Umbrales de maestría', id, 'block') : ''));
}
async function compress(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 640 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .7);
}
async function exSave(id) {
  const val = k => $(`#x-${k}`).value.trim();
  const data = Object.fromEntries(['name', 'muscle', 'cat', 'loadMode', 'brand', 'setup', 'notes'].map(k => [k, val(k)]));
  if (!data.name) return toast('Ponle un nombre', true);
  data.step = +val('step') > 0 ? +val('step') : 1.25;
  data.base = Math.max(0, +val('base') || 0);
  const file = $('#x-photo').files[0];
  if ($('#x-nophoto')?.checked) data.photo = '';
  try { if (file) data.photo = await compress(file); } catch { return toast('No se pudo leer la foto', true); }
  close();
  S.update(d => {
    if (id) d.overrides[id] = { ...d.overrides[id], ...data };
    else d.exercises.push({ id: `c-${S.uid()}`, secondary: [], main: false, lift: null, relative: false, photo: '', ...data });
  });
}

/* Editor de rutinas */
let draft = null;
const DAYS = [['', 'Sin día'], ['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes'], ['6', 'Sábado'], ['0', 'Domingo']];
function routineForm() {
  modal('Rutina', field('Nombre', 'd-name', draft.name, 'text') + choice('Día', 'd-day', DAYS, draft.day ?? '')
    + draft.items.map((it, i) => card(esc(exOf(it.exId).name), field('Series', `d-${i}-sets`, it.sets) + field('Reps mín.', `d-${i}-min`, it.reps[0]) + field('Reps máx.', `d-${i}-max`, it.reps[1])
      + choice('Tipo', `d-${i}-type`, ['W', 'TOP', 'BO', 'N', 'D', 'F'].map(t => [t, t]), it.type) + choice('Descanso', `d-${i}-rest`, [['main', 'Básico'], ['acc', 'Accesorio']], it.rest)
      + `<div class="row">${btn('dmove', '↑', `${i}|-1`)}${btn('dmove', '↓', `${i}|1`)}${btn('ddel', 'Quitar', i, 'danger')}</div>`)).join('')
    + choice('Ejercicio', 'd-new', F.catalog(db()).map(e => [e.id, e.name]), '') + btn('dadd', '+ Añadir', '', 'block') + btn('dsave', 'Guardar rutina', '', 'primary block'));
}
function readDraft() {
  draft.name = $('#d-name').value.trim();
  draft.day = $('#d-day').value === '' ? null : +$('#d-day').value;
  draft.items.forEach((it, i) => {
    const v = k => $(`#d-${i}-${k}`).value, int = k => Math.max(1, Math.round(+v(k)) || 1);
    const min = int('min');
    Object.assign(it, { sets: int('sets'), reps: [min, Math.max(min, int('max'))], type: v('type'), rest: v('rest') });
  });
}

/* Test SBD */
const TEST = [['sq', 'sq', 'Sentadilla'], ['bp', 'bp_pause', 'Press banca'], ['dl', 'dl', 'Peso muerto']];
const planner = () => {
  const best = R.sbd(db());
  return card('Test SBD', TEST.map(([k, , name]) => field(`${name}: 3er intento objetivo (kg)`, `t-${k}`, Math.round(best[k] / 2.5) * 2.5 || '', 'number', 'step="2.5"')).join('')
    + btn('tplan', 'Ver plan', '', 'block') + '<div id="t-out"></div>' + btn('tstart', 'Convertir en entreno de hoy', '', 'primary block'));
};
function testPlan() {
  const barKg = db().settings.barKg, out = [];
  for (const [k, exId, name] of TEST) {
    const goal = +$(`#t-${k}`).value;
    if (!(goal >= barKg)) { toast(`Indica el objetivo de ${name}`, true); return null; }
    const set = (type, pct, reps) => ({ type, kg: Math.max(barKg, Math.round(goal * pct / 2.5) * 2.5), reps, rpe: 0, done: false });
    out.push({ exId, name, sets: [set('W', 0, 8), set('W', .4, 5), set('W', .55, 3), set('W', .7, 2), set('W', .8, 1), set('W', .86, 1), set('TOP', .91, 1), set('TOP', .96, 1), set('TOP', 1, 1)] });
  }
  return out;
}

/* Umbrales de maestría */
function thrForm(id) {
  const r = R.exerciseRank(db(), exOf(id));
  modal(`Umbrales: ${exOf(id).name}`, '<p class="muted">9 valores de 1RM (kg), de menor a mayor.</p>'
    + Array.from({ length: 9 }, (_, i) => field(`${R.LEAGUES[i][0]} (kg)`, `h-${i}`, r.marks ? Math.round(r.marks[i] * 10) / 10 : '', 'number', 'step="0.1"')).join('')
    + btn('thrsave', 'Guardar', id, 'primary block') + btn('thrreset', 'Restaurar automáticos', id, 'ghost block'));
}

/* Progreso */
function progreso() {
  const d = db();
  const hard = d.sessions.filter(s => Date.now() - Date.parse(s.date) < 30 * 864e5 && s.exercises.some(e => e.sets.some(x => x.done && x.rpe >= 9))).length;
  const sore = Object.entries(d.joints).filter(([k, j]) => Date.now() - Date.parse(k) < 30 * 864e5 && (j.shoulder >= 2 || j.lumbar >= 2)).length;
  const sel = (k, list) => `<select data-chart="${k}" aria-label="${k}">${opts(list, String(chart[k]))}</select>`;
  const canvas = (id, t, extra = '') => card(t, `${extra}<div class="chart"><canvas id="${id}"></canvas></div>`);
  return canvas('c-ex', 'Ejercicio', sel('ex', F.catalog(d).map(e => [e.id, e.name])) + sel('metric', [['max', 'Máximo'], ['1rm', '1RM'], ['volume', 'Volumen'], ['rpe', 'RPE']]) + sel('months', [['0', 'Todo'], ['1', '1 mes'], ['3', '3 meses'], ['12', '1 año']]))
    + canvas('c-vol', 'Volumen semanal') + canvas('c-sbd', 'SBD') + canvas('c-body', 'Cuerpo')
    + card('Mapa corporal', '<div id="map"></div>') + card('Año', '<div id="heat"></div>')
    + card('Registro corporal', [['weight', 'Peso (kg)'], ['waist', 'Cintura'], ['arm', 'Brazo'], ['thigh', 'Muslo'], ['chest', 'Pecho']].map(([k, l]) => field(l, `b-${k}`, '')).join('') + field('Notas', 'b-notes', '', 'text') + btn('body', 'Guardar', '', 'primary block'))
    + card('Molestias (30 días)', `<p>${sore} días con molestia ≥2 · ${hard} sesiones con series @9–10</p>`);
}
function charts() {
  const d = db();
  C.exercise($('#c-ex'), d, chart.ex, chart.metric, +chart.months);
  C.volume($('#c-vol'), d); C.sbd($('#c-sbd'), d); C.body($('#c-body'), d);
  C.bodyMap($('#map'), d, m => {
    const rows = d.sessions.flatMap(s => s.exercises.filter(e => exOf(e.exId).muscle === m).map(e => `${S.day(new Date(s.date))} · ${esc(exOf(e.exId).name)}: ${e.sets.map(x => `${x.kg}×${x.reps}`).join(', ')}`)).slice(-8).reverse();
    modal(F.MUSCLES[m], rows.join('<br>') || 'Sin series');
  });
  C.heatmap($('#heat'), d, key => {
    const list = d.sessions.filter(s => S.day(new Date(s.date)) === key);
    modal(key, list.map(s => `<h3>${esc(s.name)}</h3>` + s.exercises.map(e => `<p>${esc(exOf(e.exId).name)}: ${e.sets.map(x => `${x.kg}×${x.reps} @${x.rpe}`).join(', ')}</p>`).join('') + btn('sedit', 'Editar', s.id) + btn('sdel', 'Borrar', s.id, 'danger')).join('') || 'Sin entreno');
  });
}

/* Más */
const SETTINGS = [['weeklyGoal', 'Meta semanal'], ['sbdGoal', 'Objetivo SBD (kg)'], ['increment', 'Incremento (kg)'], ['restMain', 'Descanso básicos (s)'], ['restAccessory', 'Descanso accesorios (s)']];
function mas() {
  const d = db(), s = d.settings;
  const ranks = F.catalog(d).filter(e => R.best(d, e)).map(e => { const r = R.exerciseRank(d, e); return `<div><span>${esc(e.name)}<br><small class="muted">${r.label} · ${r.text}</small></span><b style="color:${r.color}">${r.name}</b>${r.kind === 'maestria' ? btn('thr', 'Umbrales', e.id) : ''}</div>`; }).join('');
  return planner() + machines() + card('Calculadora de discos', field('Peso total (kg)', 'p-kg', 100) + `<label class="field">Barra<select id="p-bar">${opts([['20', '20 kg'], ['15', '15 kg']], String(s.barKg))}</select></label>${btn('plates', 'Calcular')}<div class="plates" id="p-out"></div>`)
    + card('Rangos', `<div class="list">${ranks || '<p>Sin datos</p>'}</div>`)
    + card('Logros', `<div class="list">${F.achievements.map(g => `<div><span>${g.name}<br><small class="muted">${g.desc}</small></span><span>${d.achievements[g.id] || '🔒'}</span></div>`).join('')}</div>`)
    + card('Ajustes', SETTINGS.map(([k, l]) => field(l, `s-${k}`, s[k])).join('') + field('Peso corporal (kg)', 's-bw', d.profile.bodyweight) + field('Edad', 's-age', d.profile.age)
      + `<label class="field">Sexo<select id="s-sex">${opts([['m', 'Hombre'], ['f', 'Mujer']], d.profile.sex)}</select></label>` + field('Color de acento', 's-accent', s.accent, 'color')
      + [['sound', 'Sonido'], ['vibrate', 'Vibración'], ['wakeLock', 'Pantalla encendida']].map(([k, l]) => `<label class="row">${l}<input type="checkbox" id="s-${k}" ${s[k] ? 'checked' : ''}></label>`).join('') + btn('save', 'Guardar ajustes', '', 'primary block'))
    + card('Datos', `<div class="row">${btn('json', 'Exportar JSON')}${btn('import', 'Importar JSON')}${btn('csv', 'Exportar CSV')}${btn('demo', 'Cargar demo')}${btn('nodemo', 'Borrar demo')}${btn('wipe', 'Borrar todo', '', 'danger')}</div>`);
}

function render() {
  const s = db().settings;
  document.documentElement.style.setProperty('--accent', s.accent);
  $('#app-name').textContent = s.appName;
  $('#view-title').textContent = TITLES[view];
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== view; if (v.hidden) v.innerHTML = ''; });
  document.querySelectorAll('.nav [data-view]').forEach(b => b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $(`#v-${view}`).innerHTML = { inicio, entrenar, rutinas, progreso, mas }[view]();
  if (view === 'progreso') charts();
  tick();
}
const go = v => { view = v; render(); scrollTo(0, 0); };

const act = {
  exedit: exForm, exsave: exSave, thr: thrForm,
  thrsave: id => {
    const marks = Array.from({ length: 9 }, (_, i) => +$(`#h-${i}`).value);
    if (!R.validThresholds(marks)) return toast('Deben ser 9 valores positivos y ascendentes', true);
    close(); S.update(d => { d.settings.thresholds[id] = marks; });
  },
  thrreset: id => { close(); S.update(d => { delete d.settings.thresholds[id]; }); },
  rnew: () => { draft = { id: S.uid(), name: 'Nueva rutina', day: null, items: [] }; routineForm(); },
  redit: id => { draft = structuredClone(db().routines.find(x => x.id === id)); routineForm(); },
  dadd: () => { readDraft(); const exId = $('#d-new').value; draft.items.push({ exId, sets: 3, reps: [8, 12], type: 'N', rest: exOf(exId).main ? 'main' : 'acc' }); routineForm(); },
  ddel: i => { readDraft(); draft.items.splice(i, 1); routineForm(); },
  dmove: v => {
    readDraft();
    const [i, step] = v.split('|').map(Number), l = draft.items, j = i + step;
    if (l[j]) [l[i], l[j]] = [l[j], l[i]];
    routineForm();
  },
  dsave: () => {
    readDraft();
    if (!draft.name || !draft.items.length) return toast('Pon nombre y al menos un ejercicio', true);
    close();
    S.update(d => { const i = d.routines.findIndex(x => x.id === draft.id); if (i < 0) d.routines.push(draft); else d.routines[i] = draft; });
  },
  tplan: () => {
    const plan = testPlan();
    if (plan) $('#t-out').innerHTML = plan.map(e => `<p><b>${e.name}</b><br>Aproximación: ${e.sets.slice(0, 6).map(x => `${x.kg}×${x.reps}`).join(' · ')}<br>Intentos: ${e.sets.slice(6).map(x => x.kg).join(' · ')} kg</p>`).join('');
  },
  tstart: () => {
    if (db().active) return toast('Ya tienes un entreno activo', true);
    const plan = testPlan();
    if (!plan) return;
    S.saveActive({ id: S.uid(), date: new Date().toISOString(), name: 'Test SBD', deload: false,
      exercises: plan.map(e => ({ exId: e.exId, sets: e.sets, reps: [1, 1], rest: 'main', notes: '' })) });
    go('entrenar');
  },
  start, deload: () => edit(a => { a.deload = !a.deload; }),
  type: v => edit(a => { const [i, k] = v.split('.'), x = a.exercises[i].sets[k], t = ['W', 'TOP', 'BO', 'N', 'D', 'F']; x.type = t[(t.indexOf(x.type) + 1) % 6]; }),
  step: v => { const p = v.split('.'), path = p.slice(0, 3).join('.'), el = $(`[data-set="${path}"]`); setValue(path, +el.value + p[3] * el.step); },
  done: v => {
    const [i, k] = v.split('.'), e = db().active.exercises[i], on = !e.sets[k].done;
    edit(() => { e.sets[k].done = on; });
    if (on) { startRest(e.rest === 'main' ? db().settings.restMain : db().settings.restAccessory); wake(); }
  },
  addset: i => edit(a => { const e = a.exercises[i]; e.sets.push(newSet(e.sets.at(-1)?.type || 'N', e.sets.at(-1), e.reps?.[0])); }),
  dup: v => edit(a => { const [i, k] = v.split('.'), l = a.exercises[i].sets; l.splice(+k + 1, 0, { ...l[k], done: false }); }),
  delset: v => edit(a => { const [i, k] = v.split('.'); a.exercises[i].sets.splice(k, 1); }),
  up: i => edit(a => { if (+i) a.exercises.splice(i - 1, 2, a.exercises[i], a.exercises[i - 1]); }),
  delex: i => edit(a => a.exercises.splice(i, 1)),
  swap: i => pick('Sustituir', F.similar(db(), db().active.exercises[i].exId), i),
  pick: () => pick('Añadir ejercicio', F.catalog(db()), -1),
  choose: v => { const [i, id] = v.split('|'); close(); edit(a => { if (+i < 0) a.exercises.push(newEx(id)); else a.exercises[i] = newEx(id, a.exercises[i].sets.length, a.exercises[i].reps, 'N', a.exercises[i].rest); }); },
  finish, discard: () => ask('¿Descartar el entreno activo?', 'discardOk'),
  discardOk: () => { S.saveActive(null); stopRest(); close(); wake(); render(); },
  png: async () => { try { S.download(`forge-${S.day()}.png`, await C.shareCard(card2)); } catch (e) { toast(e.message, true); } },
  copy: id => S.update(d => { const r = d.routines.find(x => x.id === id); d.routines.push({ ...structuredClone(r), id: S.uid(), name: `${r.name} (copia)`, day: null }); }),
  rname: id => modal('Renombrar', field('Nombre', 'r-name', db().routines.find(x => x.id === id).name, 'text') + btn('rsave', 'Guardar', id, 'primary block')),
  rsave: id => { const name = $('#r-name').value.trim(); if (name) S.update(d => { d.routines.find(x => x.id === id).name = name; }); close(); },
  rdel: id => ask('¿Borrar la rutina?', 'rdelOk', id),
  rdelOk: id => { close(); S.update(d => { d.routines = d.routines.filter(r => r.id !== id); }); },
  sdel: id => ask('¿Borrar la sesión?', 'sdelOk', id),
  sdelOk: id => { close(); S.deleteSession(id); },
  sedit: id => {
    const s = db().sessions.find(x => x.id === id);
    modal('Editar sesión', s.exercises.map((e, i) => `<p>${esc(exOf(e.exId).name)}</p>` + e.sets.map((x, k) => `<div class="row">${['kg', 'reps', 'rpe'].map(f => field(f, `e-${i}-${k}-${f}`, x[f])).join('')}</div>`).join('')).join('') + btn('ssave', 'Guardar', id, 'primary block'));
  },
  ssave: id => {
    const s = structuredClone(db().sessions.find(x => x.id === id));
    s.exercises.forEach((e, i) => e.sets.forEach((x, k) => ['kg', 'reps', 'rpe'].forEach(f => { x[f] = +$(`#e-${i}-${k}-${f}`).value || 0; })));
    close(); S.upsertSession(s);
  },
  body: () => {
    const row = { date: S.day() };
    ['weight', 'waist', 'arm', 'thigh', 'chest', 'notes'].forEach(k => { const v = $(`#b-${k}`).value; if (v) row[k] = k === 'notes' ? v : +v; });
    if (Object.keys(row).length < 2) return toast('Rellena algún campo', true);
    S.update(d => { const old = d.bodyLog.find(b => b.date === row.date); if (old) Object.assign(old, row); else d.bodyLog.push(row); if (row.weight) d.profile.bodyweight = row.weight; });
    toast('Guardado');
  },
  plates: () => {
    const bar = +$('#p-bar').value;
    let side = (+$('#p-kg').value - bar) / 2;
    if (side < 0) return toast('El peso es menor que la barra', true);
    const out = [];
    for (const [kg, color, h] of [[25, '#d62828', 120], [20, '#1d5fbf', 120], [15, '#f2c500', 105], [10, '#2a9d48', 90], [5, '#eef1f2', 70], [2.5, '#e5484d', 56], [1.25, '#b8c0c6', 44]])
      while (side >= kg - 1e-9) { side -= kg; out.push(`<i style="background:${color};height:${h}px">${kg}</i>`); }
    $('#p-out').innerHTML = `<span>Por lado:</span>${out.join('') || 'sin discos'}${side > .01 ? `<span>faltan ${n1(side)} kg</span>` : ''}`;
  },
  save: () => {
    S.update(d => {
      SETTINGS.forEach(([k]) => { const v = +$(`#s-${k}`).value; if (v > 0) d.settings[k] = v; });
      ['sound', 'vibrate', 'wakeLock'].forEach(k => { d.settings[k] = $(`#s-${k}`).checked; });
      d.settings.accent = $('#s-accent').value; d.settings.barKg = +$('#p-bar').value;
      d.profile.bodyweight = +$('#s-bw').value || d.profile.bodyweight; d.profile.age = +$('#s-age').value || d.profile.age; d.profile.sex = $('#s-sex').value;
    });
    wake(); toast('Ajustes guardados');
  },
  json: () => S.exportJSON(),
  csv: () => S.exportCSV(Object.fromEntries(F.catalog(db()).map(e => [e.id, e.name]))),
  import: () => $('#import-file').click(),
  demo: () => S.loadDemo(), nodemo: () => S.clearDemo(),
  wipe: () => modal('Borrar todo', field('Escribe BORRAR', 'w-text', '', 'text') + btn('wipeOk', 'Borrar todo', '', 'danger block')),
  wipeOk: () => { if (S.wipe($('#w-text').value)) location.reload(); else toast('Escribe BORRAR exactamente', true); }
};

document.addEventListener('click', e => {
  audio ||= window.AudioContext ? new AudioContext() : null;
  const nav = e.target.closest('.nav [data-view]'), b = e.target.closest('[data-a]');
  if (nav) go(nav.dataset.view);
  else if (b) act[b.dataset.a](b.dataset.v);
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.set) setValue(d.set, t.value);
  else if (d.chart) { chart[d.chart] = t.value; if ($('#c-ex')) C.exercise($('#c-ex'), db(), chart.ex, chart.metric, +chart.months); }
  else if (d.joint && t.value !== '') S.update(x => { x.joints[S.day()] = { ...x.joints[S.day()], [d.joint]: +t.value }; delete x.joints[S.day()].demo; });
  else if (d.note !== undefined) {
    const id = db().active.exercises[d.note].exId;
    db().overrides[id] = { ...db().overrides[id], setup: t.value };
    S.saveActive(db().active);
  }
});
$('#modal-close').onclick = close;
$('#timer-skip').onclick = stopRest;
$('#timer-minus').onclick = () => { if (rest) { rest.end -= 15000; tick(); } };
$('#timer-plus').onclick = () => { if (rest) { rest.end += 15000; rest.total += 15; tick(); } };
$('#import-file').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try { S.importJSON(await file.text()); toast('Backup importado'); } catch (err) { toast(err.message, true); }
  e.target.value = '';
};
addEventListener('forge:change', () => { if (!$('#modal').open || view !== 'entrenar') render(); });
addEventListener('forge:error', e => toast(e.detail, true));
document.addEventListener('visibilitychange', wake);
setInterval(tick, 500);
render();
})();
