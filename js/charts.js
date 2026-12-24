/* Gráficas, mapa corporal, heatmap y tarjeta PNG. */
window.Charts = (() => {
  'use strict';
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const short = d => new Date(d).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  const since = months => months ? Date.now() - months * 30.44 * 864e5 : 0;

  function draw(canvas, type, labels, datasets, extra = {}) {
    if (!window.Chart) {
      canvas.replaceWith(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Gráfica no disponible sin conexión en la primera carga.' }));
      return null;
    }
    Chart.getChart(canvas)?.destroy();
    const axis = { ticks: { color: '#8b969c', maxTicksLimit: 8 }, grid: { color: 'rgba(255,255,255,.07)' } };
    const scales = { x: axis, y: axis };
    if (datasets.some(d => d.yAxisID === 'y1')) scales.y1 = { ...axis, position: 'right', grid: { display: false } };
    return new Chart(canvas, {
      type, data: { labels, datasets },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#eef1f2', boxWidth: 12 } } }, scales, ...extra
      }
    });
  }
  const line = (label, data, color, more = {}) =>
    ({ label, data, borderColor: color, backgroundColor: color, tension: .25, pointRadius: 3, spanGaps: true, ...more });

  // metric: 'max' | '1rm' | 'volume' | 'rpe'; months: 0 = todo
  function exercise(canvas, db, exId, metric = '1rm', months = 0) {
    const ex = window.FORGE_DATA.find(db, exId);
    const rows = ex ? window.Ranks.history(db, ex).filter(h => Date.parse(h.date) >= since(months)) : [];
    const names = { max: 'Peso máx. (kg)', '1rm': '1RM estimado (kg)', volume: 'Volumen (kg)', rpe: 'RPE medio' };
    return draw(canvas, 'line', rows.map(r => short(r.date)),
      [line(names[metric], rows.map(r => r[metric] === null ? null : +r[metric].toFixed(1)), css('--accent'))]);
  }

  function volume(canvas, db) {
    const sets = window.Ranks.muscleSets(db, 7);
    const keys = Object.keys(sets), [min, max] = db.settings.volumeRange;
    return draw(canvas, 'bar', keys.map(k => window.FORGE_DATA.MUSCLES[k]), [
      { label: 'Series (7 días)', data: keys.map(k => sets[k]), backgroundColor: css('--orange') },
      line('Mínimo', keys.map(() => min), '#4cd787', { type: 'line', pointRadius: 0 }),
      line('Máximo', keys.map(() => max), '#ff5a5f', { type: 'line', pointRadius: 0 })
    ]);
  }

  // Una sola pasada: máximo acumulado de cada levantamiento.
  function sbd(canvas, db) {
    const R = window.Ranks, { bodyweight, sex } = db.profile;
    const catalog = new Map(window.FORGE_DATA.catalog(db).map(e => [e.id, e]));
    const best = { sq: 0, bp: 0, dl: 0 };
    const points = [];
    db.sessions.forEach(s => {
      s.exercises.forEach(e => {
        const ex = catalog.get(e.exId);
        if (!ex?.lift) return;
        e.sets.forEach(x => {
          if (!x.done || x.type === 'W' || !(x.reps > 0)) return;
          best[ex.lift] = Math.max(best[ex.lift], R.epley(R.load(ex, x.kg, bodyweight), x.reps));
        });
      });
      if (!(best.sq && best.bp && best.dl)) return;
      const total = best.sq + best.bp + best.dl;
      points.push({ date: s.date, total, dots: R.dots(total, bodyweight, sex) });
    });
    return draw(canvas, 'line', points.map(p => short(p.date)), [
      line('Total SBD (kg)', points.map(p => +p.total.toFixed(1)), css('--accent')),
      line('DOTS', points.map(p => +p.dots.toFixed(1)), css('--orange'), { yAxisID: 'y1' })
    ]);
  }

  function body(canvas, db) {
    const rows = [...db.bodyLog].sort((a, b) => a.date.localeCompare(b.date));
    const average = rows.map(r => {
      const end = Date.parse(r.date);
      const win = rows.filter(x => x.weight > 0 && Date.parse(x.date) <= end && Date.parse(x.date) > end - 7 * 864e5);
      return win.length ? +(win.reduce((t, x) => t + +x.weight, 0) / win.length).toFixed(2) : null;
    });
    return draw(canvas, 'line', rows.map(r => short(`${r.date}T12:00`)), [
      line('Peso (kg)', rows.map(r => r.weight || null), '#8b969c', { showLine: false }),
      line('Media 7 días', average, css('--accent'), { pointRadius: 0 }),
      line('Cintura (cm)', rows.map(r => r.waist || null), css('--orange'), { yAxisID: 'y1' })
    ]);
  }

  // [músculo, x, y, ancho, alto] con centro del cuerpo en x=0; se reflejan si x>0.
  const FRONT = [['hombro', 30, 62, 24, 26], ['pecho', 2, 68, 29, 32], ['biceps', 38, 92, 17, 42], ['core', -18, 104, 36, 72], ['cuadriceps', 3, 188, 27, 98], ['gemelo', 7, 298, 18, 76]];
  const BACK = [['delt_post', 31, 62, 23, 24], ['manguito', 8, 66, 21, 20], ['espalda', 3, 88, 27, 54], ['triceps', 39, 90, 17, 44], ['lumbar', -16, 146, 32, 32], ['gluteo', 2, 181, 29, 38], ['femoral', 3, 223, 27, 70], ['gemelo', 6, 298, 21, 68]];

  function bodyMap(container, db, onSelect) {
    const recent = window.Ranks.muscleSets(db, 3), older = window.Ranks.muscleSets(db, 7, 3);
    const level = v => !v ? 0 : v < 4 ? 1 : v < 10 ? 2 : v < 15 ? 3 : 4;
    const figure = (parts, cx, title) => `<circle cx="${cx}" cy="34" r="19" fill="#22282b"/><text x="${cx}" y="405" fill="#8b969c" text-anchor="middle" font-size="14">${title}</text>` +
      parts.map(([m, x, y, w, h]) => (x > 0 ? [cx + x, cx - x - w] : [cx + x]).map(px =>
        `<rect data-muscle="${m}" data-load="${level(recent[m] + older[m] / 2)}" x="${px}" y="${y}" width="${w}" height="${h}" rx="9" tabindex="0" role="button" aria-label="${window.FORGE_DATA.MUSCLES[m]}"><title>${window.FORGE_DATA.MUSCLES[m]}</title></rect>`).join('')).join('');
    container.innerHTML = `<svg class="bodymap" viewBox="0 0 320 415">${figure(FRONT, 80, 'Frontal')}${figure(BACK, 240, 'Trasera')}</svg>`;
    container.querySelectorAll('[data-muscle]').forEach(el => {
      el.onclick = () => onSelect?.(el.dataset.muscle);
      el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.onclick(); } };
    });
  }

  function heatmap(container, db, onDay) {
    const count = new Map();
    db.sessions.forEach(s => {
      const k = window.Store.day(new Date(s.date));
      count.set(k, (count.get(k) || 0) + s.exercises.reduce((t, e) => t + e.sets.filter(x => x.done).length, 0));
    });
    const d = new Date();
    const today = window.Store.day(d);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7 - 52 * 7);
    container.classList.add('heatmap');
    container.replaceChildren();
    for (let key = window.Store.day(d); key <= today; d.setDate(d.getDate() + 1), key = window.Store.day(d)) {
      const n = count.get(key) || 0, day = key;
      const b = Object.assign(document.createElement('button'), { type: 'button', title: `${key}: ${n} series` });
      b.setAttribute('aria-label', b.title);
      b.dataset.level = !n ? 0 : n < 12 ? 1 : n < 20 ? 2 : 3;
      b.onclick = () => onDay?.(day);
      container.append(b);
    }
    container.scrollLeft = container.scrollWidth;
  }

  // data: {appName,title,date,durationSec,volume,sets,prs:[],ranks:[],total,accent}
  async function shareCard(data) {
    await Promise.all([document.fonts.load('100px "Bebas Neue"'), document.fonts.load('600 40px Inter')]).catch(() => {});
    const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 });
    const g = c.getContext('2d'), accent = data.accent || '#f5c518';
    const text = (t, x, y, size, color = '#eef1f2', font = '"Bebas Neue", Impact') => {
      g.fillStyle = color;
      g.font = `${size}px ${font}`;
      g.fillText(String(t), x, y, 1000 - x);
    };
    g.fillStyle = '#090b0c';
    g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = accent;
    g.fillRect(80, 100, 160, 14);
    text(data.appName, 80, 210, 80, accent);
    text(data.title, 80, 390, 170);
    text(new Date(data.date).toLocaleDateString('es-ES', { dateStyle: 'long' }), 80, 460, 40, '#8b969c', 'Inter');
    [['Duración', `${Math.round(data.durationSec / 60)} min`], ['Volumen', `${Math.round(data.volume).toLocaleString('es-ES')} kg`],
      ['Series efectivas', data.sets], ['Total SBD est.', data.total ? `${Math.round(data.total)} kg` : 'Pendiente']]
      .forEach(([label, value], i) => {
        const y = 600 + i * 200;
        text(label, 80, y, 38, '#8b969c', 'Inter');
        text(value, 80, y + 120, 130, i === 1 ? accent : '#eef1f2');
      });
    let y = 1440;
    const block = (title, list) => {
      if (!list?.length) return;
      text(title, 80, y, 60, accent);
      list.slice(0, 3).forEach(item => { y += 55; text(item, 80, y, 36, '#eef1f2', 'Inter'); });
      y += 90;
    };
    block('Récords', data.prs);
    block('Rangos subidos', data.ranks);
    return new Promise((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error('No se pudo generar la imagen.')), 'image/png'));
  }

  return { exercise, volume, sbd, body, bodyMap, heatmap, shareCard };
})();
