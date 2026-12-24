/* Catálogo, rutina por defecto y logros. */
window.FORGE_DATA = (() => {
  'use strict';
  const MUSCLES = {
    pecho: 'Pecho', espalda: 'Espalda', hombro: 'Hombro', delt_post: 'Deltoide posterior',
    biceps: 'Bíceps', triceps: 'Tríceps', cuadriceps: 'Cuádriceps', femoral: 'Femoral',
    gluteo: 'Glúteo', gemelo: 'Gemelo', core: 'Core', lumbar: 'Lumbar', manguito: 'Manguito rotador'
  };
  const CATS = { barra: 'Barra', mancuerna: 'Mancuerna', placas: 'Máquina', polea: 'Polea', corporal: 'Peso corporal' };
  const SWAPS = [
    ['pec_machine', 'hs_chest', 'bp_db', 'incline_db'],
    ['row_cs', 'hs_row', 'row_cable', 'row_bar'],
    ['pulldown', 'pulldown_neutral', 'pullup'],
    ['sq', 'sq_pause', 'pendulum', 'hack', 'leg_press'],
    ['bp_pause', 'bp_tng', 'bp_spoto', 'bp_light'],
    ['dl', 'dl_pause', 'rdl']
  ];

  // id|nombre|músculo|categoría|secundarios|flags (m=básico, sq/bp/dl=SBD, r=rango por peso corporal)
  const RAW = `
sq|Sentadilla con barra|cuadriceps|barra|gluteo,lumbar,core|m,sq,r
sq_pause|Sentadilla con pausa|cuadriceps|barra|gluteo,core|m,r
bp_pause|Press banca con pausa|pecho|barra|triceps,hombro|m,bp,r
bp_tng|Press banca|pecho|barra|triceps,hombro|m,bp,r
bp_spoto|Press Spoto|pecho|barra|triceps,hombro|m
bp_light|Banca técnica tempo|pecho|barra|triceps,hombro|m,bp
dl|Peso muerto|femoral|barra|gluteo,lumbar,espalda|m,dl,r
dl_pause|Peso muerto con pausa|femoral|barra|gluteo,lumbar|m
rdl|Peso muerto rumano|femoral|barra|gluteo,lumbar|m,r
ohp|Press militar|hombro|barra|triceps,core|m,r
row_bar|Remo con barra|espalda|barra|biceps,lumbar|r
hip_thrust|Hip thrust|gluteo|barra|femoral|r
bp_db|Press con mancuernas|pecho|mancuerna|triceps,hombro|
incline_db|Press inclinado con mancuernas|pecho|mancuerna|triceps,hombro|
lat_db|Elevación lateral con mancuernas|hombro|mancuerna||
curl_db|Curl con mancuernas|biceps|mancuerna||
curl_hammer|Curl martillo|biceps|mancuerna||
pendulum|Sentadilla péndulo|cuadriceps|placas|gluteo|
hack|Sentadilla hack|cuadriceps|placas|gluteo|
leg_press|Prensa de piernas|cuadriceps|placas|gluteo|
leg_ext|Extensión de cuádriceps|cuadriceps|placas||
leg_curl|Curl femoral sentado|femoral|placas||
leg_curl_lying|Curl femoral tumbado|femoral|placas||
calf|Gemelo en máquina|gemelo|placas||
hs_chest|Hammer Iso-Lateral Chest|pecho|placas|triceps,hombro|
hs_row|Hammer Iso-Lateral Back|espalda|placas|biceps|
row_cs|Remo con pecho apoyado|espalda|placas|biceps,delt_post|
pec_machine|Pec deck|pecho|placas||
lat_raise|Elevación lateral en máquina|hombro|placas||
rear_delt|Deltoide posterior en máquina|delt_post|placas|espalda|
curl_preacher|Curl predicador|biceps|placas||
pulldown|Jalón prono|espalda|polea|biceps|
pulldown_neutral|Jalón neutro|espalda|polea|biceps|
row_cable|Remo en polea|espalda|polea|biceps|
tri_cable|Extensión de tríceps en polea|triceps|polea||
tri_overhead|Tríceps sobre la cabeza|triceps|polea||
face_pull|Face pull|delt_post|polea|manguito|
rot_ext|Rotación externa|manguito|polea||
core_cable|Crunch en polea|core|polea||
pallof|Press Pallof|core|polea||
pullup|Dominadas|espalda|corporal|biceps|r
dip|Fondos|pecho|corporal|triceps,hombro|r
leg_raise|Elevación de piernas colgado|core|corporal||
plank|Plancha (reps = segundos)|core|corporal||
back_ext|Extensión lumbar 45°|lumbar|corporal|gluteo,femoral|`;

  const exercises = RAW.trim().split('\n').map(line => {
    const [id, name, muscle, cat, sec, fl] = line.split('|');
    const flags = fl.split(',');
    const main = flags.includes('m');
    return {
      id, name, muscle, cat, secondary: sec ? sec.split(',') : [],
      main, lift: ['sq', 'bp', 'dl'].find(x => flags.includes(x)) || null,
      relative: flags.includes('r'),
      step: main || ['pendulum', 'hack', 'leg_press'].includes(id) ? 2.5 : 1.25,
      loadMode: 'total', base: 0, brand: '', setup: '', notes: '', photo: ''
    };
  });

  // Cada ejercicio: [id, series, repsMin, repsMax, tipo]
  const routine = (id, name, day, list) => ({
    id, name, day,
    items: list.map(([exId, sets, min, max, type = 'N']) => ({
      exId, sets, reps: [min, max], type,
      rest: exercises.find(e => e.id === exId).main ? 'main' : 'acc'
    }))
  });
  const routines = [
    routine('r-upper', 'Upper', 1, [['bp_pause', 1, 2, 4, 'TOP'], ['bp_pause', 3, 4, 6, 'BO'], ['row_cs', 4, 6, 10], ['lat_raise', 3, 12, 20], ['curl_preacher', 3, 8, 12], ['tri_cable', 3, 10, 15]]),
    routine('r-lower', 'Lower', 2, [['sq', 1, 2, 4, 'TOP'], ['sq', 3, 4, 6, 'BO'], ['pendulum', 3, 8, 12], ['leg_curl', 3, 10, 15], ['calf', 4, 10, 15]]),
    routine('r-push', 'Push', 4, [['bp_light', 3, 5, 8], ['pec_machine', 3, 8, 12], ['tri_overhead', 3, 10, 15], ['lat_raise', 4, 12, 20], ['rear_delt', 3, 12, 20]]),
    routine('r-pull', 'Pull', 5, [['dl', 1, 2, 4, 'TOP'], ['dl', 2, 4, 5, 'BO'], ['row_cs', 3, 8, 10], ['pulldown_neutral', 3, 8, 12], ['curl_db', 3, 8, 12], ['face_pull', 3, 12, 20]]),
    routine('r-legs', 'Legs', 6, [['sq', 3, 4, 6], ['pendulum', 3, 10, 15], ['leg_ext', 3, 10, 15], ['core_cable', 3, 10, 15]])
  ];

  // Lista completa: base + propios, con los ajustes de máquina del usuario.
  function catalog(db) {
    return [...exercises, ...db.exercises].map(e => ({ ...e, ...(db.overrides[e.id] || {}) }));
  }
  const find = (db, id) => catalog(db).find(e => e.id === id);
  const similar = (db, id) => {
    const all = catalog(db), me = all.find(e => e.id === id);
    if (!me) return [];
    const group = SWAPS.find(g => g.includes(id)) || [];
    return all.filter(e => e.id !== id && (group.includes(e.id) || e.muscle === me.muscle))
      .sort((a, b) => group.includes(b.id) - group.includes(a.id));
  };

  // stats: {sbd, sessions, prs, volume, perfectWeeks, deloads, checkins, weighIns}
  const goal = (id, name, desc, key, target) => ({ id, name, desc, key, target, test: s => (s[key] || 0) >= target });
  const achievements = [
    goal('first', 'Primer hierro', 'Completa tu primer entreno', 'sessions', 1),
    goal('s50', 'Medio centenar', '50 entrenos registrados', 'sessions', 50),
    goal('sbd300', 'Club de los 300', 'Total SBD de 300 kg', 'sbd', 300),
    goal('sbd350', 'Club de los 350', 'Total SBD de 350 kg', 'sbd', 350),
    goal('sbd400', 'Club de los 400', 'Total SBD de 400 kg', 'sbd', 400),
    goal('streak4', 'Constancia', '4 semanas seguidas cumpliendo la meta', 'perfectWeeks', 4),
    goal('deload', 'Descarga inteligente', 'Completa un entreno en descarga', 'deloads', 1),
    goal('pr10', '10 récords', 'Bate 10 PRs', 'prs', 10),
    goal('vol100', '100 toneladas', '100.000 kg acumulados', 'volume', 100000),
    goal('joint10', 'Escucha al cuerpo', '10 check-ins articulares', 'checkins', 10),
    goal('bw14', 'Báscula fiel', '14 registros de peso corporal', 'weighIns', 14)
  ];

  return { MUSCLES, CATS, exercises, routines, achievements, catalog, find, similar };
})();
