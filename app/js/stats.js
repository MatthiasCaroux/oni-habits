// Graphes de l'accueil et de la page Tendances. Tout est calculé à partir des données du téléphone.
// Règle : une donnée absente n'est jamais un zéro (pas de barre, pas de point).

import { addDays, isoWeek, mondayOf, parseYmd, ymd } from './dates.js';
import { getDay, getState, getWeek, isOn } from './store.js';
import { plannedSessions, sessionsOfWeek } from './xp.js';
import { fr, frDec } from './ui.js';

export const SLEEP_TARGET = 8; // heures, valeur par défaut du coach
const INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const f1 = (n) => n.toFixed(1);

// Les n jours qui finissent à `key` (inclus), du plus ancien au plus récent.
function lastDays(key, n) {
  const end = parseYmd(key);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = ymd(addDays(end, -i));
    out.push({ k, d: getDay(k), initial: INITIALS[parseYmd(k).getDay()] });
  }
  return out;
}

const hasDay = (k) => !!getState().days[k];
const avg = (vals) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);

export function fmtHours(h) {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
function fmtGap(h) {
  const m = Math.round(h * 60);
  if (m === 0) return 'pile 8 h';
  const a = Math.abs(m);
  const txt = a >= 60 ? `${Math.floor(a / 60)} h ${String(a % 60).padStart(2, '0')}` : `${a} min`;
  return `${m > 0 ? '+' : '−'}${txt}`;
}
const card = (title, right, body, cls = '') => `<section class="card gcard${cls ? ' ' + cls : ''}">
    <div class="sec-h"><h2>${title}</h2>${right ? `<span class="tag">${right}</span>` : ''}</div>
    ${body}
  </section>`;

// ---------- Accueil : anneaux concentriques du jour ----------

export function hero(key) {
  const t = getState().targets;
  const d = getDay(key);
  const items = [];
  if (isOn('steps')) items.push({ label: 'Pas', pct: d.steps / t.steps, ok: d.steps != null && d.steps >= t.steps,
    val: d.steps == null ? '—' : fr(d.steps), of: `/ ${fr(t.steps)}` });
  if (isOn('kcal')) items.push({ label: 'Calories', pct: d.kcal / t.kcalMin, warn: d.kcal > t.kcalMax,
    ok: d.kcal != null && d.kcal >= t.kcalMin && d.kcal <= t.kcalMax,
    val: d.kcal == null ? '—' : fr(d.kcal), of: t.kcalMin === t.kcalMax ? `/ ${fr(t.kcalMax)}` : `/ ${fr(t.kcalMin)}–${fr(t.kcalMax)}` });
  if (isOn('water')) items.push({ label: 'Eau', pct: d.water / t.water, ok: d.water >= t.water,
    val: frDec(d.water, 2), of: `/ ${frDec(t.water, 2)} L` });
  const sleepOn = isOn('sleep');
  if (!items.length && !sleepOn) return '';

  const radii = [64, 48, 32];
  const rings = items.map((it, i) => {
    const r = radii[i];
    const c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(1, it.pct || 0));
    return `<circle cx="75" cy="75" r="${r}" class="trk"/>${p > 0
      ? `<circle cx="75" cy="75" r="${r}" class="arc c${i + 1}${it.warn ? ' warn' : ''}" stroke-dasharray="${f1(p * c)} ${f1(c)}" transform="rotate(-90 75 75)"/>` : ''}`;
  }).join('');
  const okCount = items.filter((it) => it.ok).length;
  const legend = items.map((it, i) => `<div class="lg"><i class="c${i + 1}${it.warn ? ' warn' : ''}"></i><span>${it.label}</span>
      <b>${it.val} <small>${it.of}</small></b></div>`).join('');
  const sleep = sleepOn ? `<div class="night">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>
      <span>Nuit · ${d.sleep == null ? '—' : fmtHours(d.sleep)}</span>
      <span class="bar"><i style="width:${d.sleep == null ? 0 : Math.min(100, Math.round((d.sleep / SLEEP_TARGET) * 100))}%"></i></span>
      <small>${SLEEP_TARGET} h</small>
    </div>` : '';
  return `<a class="card hero${items.length ? '' : ' solo'}" href="#/saisie/${key}" aria-label="Ma journée en chiffres : ${items.map((it) => `${it.label} ${it.val}`).join(', ')}. Ouvrir la saisie">
    ${items.length ? `<svg class="hring" viewBox="0 0 150 150" aria-hidden="true">${rings}
      <text x="75" y="83" text-anchor="middle" class="ctr">${okCount}/${items.length}</text></svg>
    <div class="legend2">${legend}</div>` : ''}
    ${sleep}
  </a>`;
}

// ---------- Pas sur 7, 14 ou 30 jours ----------

export function stepsChart(key, n) {
  if (!isOn('steps')) return '';
  const t = getState().targets;
  const days = lastDays(key, n);
  const vals = days.filter((x) => x.d.steps != null).map((x) => x.d.steps);
  const W = 326; const H = 130; const top = 18; const base = 104;
  const max = Math.max(t.steps * 1.3, ...vals);
  const y = (v) => base - (v / max) * (base - top);
  const bw = n <= 7 ? 30 : n <= 14 ? 16 : 7;
  const gap = (W - n * bw) / n;
  const rx = Math.min(7, bw / 2 - 1);
  const best = n <= 14 && vals.length ? Math.max(...vals) : null;
  let bestDone = false;
  const bars = days.map((x, i) => {
    const cx = gap / 2 + i * (bw + gap);
    const mid = f1(cx + bw / 2);
    const isKey = x.k === key;
    const showLabel = n <= 7 || isKey || (n <= 14 ? i % 2 === (n - 1) % 2 : (n - 1 - i) % 5 === 0);
    const label = showLabel ? `<text x="${mid}" y="${H - 6}" text-anchor="middle" class="ax${isKey ? ' on' : ''}">${n <= 14 ? x.initial : parseYmd(x.k).getDate()}</text>` : '';
    if (x.d.steps == null) return `<rect x="${f1(cx)}" y="${base - 2}" width="${bw}" height="2" class="none"/>${label}`;
    const h = Math.max(3, base - y(x.d.steps));
    let top2 = '';
    if (best != null && x.d.steps === best && !bestDone) {
      bestDone = true;
      top2 = `<text x="${mid}" y="${f1(base - h - 6)}" text-anchor="middle" class="val">${fr(best)}</text>`;
    }
    return `<rect x="${f1(cx)}" y="${f1(base - h)}" width="${bw}" height="${f1(h)}" rx="${rx}" class="${x.d.steps >= t.steps ? 'hit' : 'miss'}${isKey ? ' cur' : ''}"/>${top2}${label}`;
  }).join('');
  const m = avg(vals);
  return card('Pas', m == null ? '' : `moy. <b>${fr(Math.round(m))}</b>`,
    `<svg class="gr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pas des ${n} derniers jours, ${vals.filter((v) => v >= t.steps).length} jours à l'objectif de ${fr(t.steps)}">
      <line x1="0" x2="${W}" y1="${f1(y(t.steps))}" y2="${f1(y(t.steps))}" class="goal"/>
      <text x="${W}" y="${f1(y(t.steps) - 6)}" text-anchor="end" class="ax">${fr(t.steps)}</text>
      ${bars}
    </svg>`);
}

// Deux tuiles résumé sous le graphe des pas : sommeil moyen et poids.
export function summaryTiles(key, n) {
  const out = [];
  if (isOn('sleep')) {
    const vals = lastDays(key, n).filter((x) => x.d.sleep != null).map((x) => x.d.sleep);
    const m = avg(vals);
    out.push(`<div class="card tile2"><span class="kicker">Sommeil · ${n} j</span><b>${m == null ? '—' : fmtHours(m)}</b>
      <small class="${m != null && m < SLEEP_TARGET ? 'neg' : ''}">${m == null ? 'pas encore de nuit' : `${fmtGap(m - SLEEP_TARGET)} / nuit`}</small></div>`);
  }
  if (isOn('weight')) {
    const w = weights(10);
    const last = w.length ? w[w.length - 1].v : null;
    const delta = w.length > 1 ? last - w[0].v : null;
    out.push(`<div class="card tile2"><span class="kicker">Poids</span><b>${last == null ? '—' : `${frDec(last)} kg`}</b>
      <small>${delta == null ? 'pèse-toi une fois par semaine' : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${frDec(Math.abs(delta))} kg en ${w.length - 1} sem.`}</small></div>`);
  }
  return out.length ? `<div class="grid2">${out.join('')}</div>` : '';
}

// ---------- Tendances : régularité de la semaine (anneaux) ----------

function regularity(key) {
  const t = getState().targets;
  const monday = mondayOf(parseYmd(key));
  const n = Math.min(7, Math.round((parseYmd(key) - monday) / 86400000) + 1);
  const days = lastDays(key, n);
  const count = (fn) => days.filter((x) => fn(x.d)).length;
  const rows = [];
  if (isOn('steps')) rows.push(['Pas', count((d) => d.steps != null && d.steps >= t.steps), n]);
  if (isOn('kcal')) rows.push(['Kcal', count((d) => d.kcal != null && d.kcal >= t.kcalMin && d.kcal <= t.kcalMax), n]);
  if (isOn('water')) rows.push(['Eau', count((d) => d.water >= t.water), n]);
  if (isOn('sleep')) rows.push(['Nuit 8 h', count((d) => d.sleep != null && d.sleep >= SLEEP_TARGET), n]);
  if (isOn('session')) { const wk = ymd(monday); rows.push(['Séances', sessionsOfWeek(wk).length, plannedSessions(wk)]); }
  if (!rows.length) return '';
  const C = 2 * Math.PI * 22;
  const donuts = rows.map(([label, v, of]) => {
    const p = of ? Math.min(1, v / of) : 0;
    return `<div class="donut"><svg viewBox="0 0 58 58" role="img" aria-label="${label} : ${v} sur ${of}">
        <circle cx="29" cy="29" r="22" class="trk"/>
        ${p > 0 ? `<circle cx="29" cy="29" r="22" class="arc${p >= 0.7 ? '' : ' low'}" stroke-dasharray="${f1(p * C)} ${f1(C)}" transform="rotate(-90 29 29)"/>` : ''}
        <text x="29" y="34" text-anchor="middle">${v}/${of}</text></svg><span>${label}</span></div>`;
  }).join('');
  return card(`Régularité · semaine ${isoWeek(monday)}`, 'objectifs tenus',
    `<div class="donuts" style="grid-template-columns:repeat(${rows.length},minmax(0,1fr))">${donuts}</div>`);
}

// ---------- Tendances : calendrier des pas sur 5 semaines ----------

function stepsCalendar(key) {
  if (!isOn('steps')) return '';
  const t = getState().targets;
  const firstMonday = addDays(mondayOf(parseYmd(key)), -28);
  let hits = 0;
  const rows = [];
  for (let w = 0; w < 5; w++) {
    const monday = addDays(firstMonday, w * 7);
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const k = ymd(addDays(monday, i));
      const d = getDay(k);
      let cls = 'l0';
      if (k > key) cls = 'fut';
      else if (d.steps != null) {
        const r = d.steps / t.steps;
        cls = r >= 1 ? 'l3' : r >= 0.5 ? 'l2' : 'l1';
        if (r >= 1) hits++;
      }
      cells.push(`<i class="${cls}${k === key ? ' cur' : ''}" title="${k}${d.steps != null ? ' : ' + fr(d.steps) + ' pas' : ''}"></i>`);
    }
    rows.push(`<span>S${isoWeek(monday)}</span>${cells.join('')}`);
  }
  return card('Pas · calendrier', `${hits} jour${hits > 1 ? 's' : ''} à ${fr(t.steps)}`,
    `<div class="heat" role="img" aria-label="Pas des 5 dernières semaines, ${hits} jours à l'objectif">
      <span></span><b>L</b><b>M</b><b>M</b><b>J</b><b>V</b><b>S</b><b>D</b>
      ${rows.join('')}
    </div>
    <div class="heatkey">Moins <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> Objectif</div>`);
}

// ---------- Tendances : calories dans la cible (une ligne par jour) ----------

function kcalBullets(key) {
  if (!isOn('kcal')) return '';
  const t = getState().targets;
  const days = lastDays(key, 7);
  const vals = days.filter((x) => x.d.kcal != null).map((x) => x.d.kcal);
  if (!vals.length) return '';
  const max = Math.max(t.kcalMax * 1.25, ...vals);
  const pc = (v) => `${f1((v / max) * 100)}%`;
  const inZone = days.filter((x) => x.d.kcal != null && x.d.kcal >= t.kcalMin && x.d.kcal <= t.kcalMax).length;
  const rows = days.map((x) => {
    const v = x.d.kcal;
    const ok = v != null && v >= t.kcalMin && v <= t.kcalMax;
    return `<div class="bul${ok ? ' ok' : ''}${x.k === key ? ' cur' : ''}"><span class="d">${x.initial}</span>
      <span class="trk"><i class="zone" style="left:${pc(t.kcalMin)};width:${pc(t.kcalMax - t.kcalMin)}"></i>${v == null ? ''
        : `<i class="val" style="width:${pc(v)}"></i><i class="tick" style="left:${pc(v)}"></i>`}</span>
      <b>${v == null ? '—' : fr(v)}</b></div>`;
  }).join('');
  return card('Calories · dans la cible ?', `${inZone} / 7 jours`,
    `<div class="buls" role="img" aria-label="Calories des 7 derniers jours, ${inZone} jours dans la cible de ${fr(t.kcalMin)} à ${fr(t.kcalMax)}">${rows}</div>
    <p class="hint">Zone en pointillés : ta cible ${fr(t.kcalMin)} – ${fr(t.kcalMax)} kcal.</p>`);
}

// ---------- Tendances : sommeil, écart à 8 h ----------

function sleepGap(key) {
  if (!isOn('sleep')) return '';
  const days = lastDays(key, 14);
  const vals = days.filter((x) => x.d.sleep != null).map((x) => x.d.sleep);
  if (!vals.length) return '';
  const W = 326; const H = 124; const base = 60; const ppH = 20; const x0 = 30;
  const step = (W - x0) / 14; const bw = Math.min(14, step - 6);
  const bars = days.map((x, i) => {
    const cx = x0 + i * step + (step - bw) / 2;
    const isKey = x.k === key;
    const label = (i % 2 === 1 || isKey) ? `<text x="${f1(cx + bw / 2)}" y="${H - 4}" text-anchor="middle" class="ax${isKey ? ' on' : ''}">${x.initial}</text>` : '';
    if (x.d.sleep == null) return `<rect x="${f1(cx)}" y="${base - 1}" width="${f1(bw)}" height="2" class="none"/>${label}`;
    const g = Math.max(-2.6, Math.min(2.6, x.d.sleep - SLEEP_TARGET));
    const h = Math.max(2, Math.abs(g) * ppH);
    const yy = g >= 0 ? base - h : base;
    return `<rect x="${f1(cx)}" y="${f1(yy)}" width="${f1(bw)}" height="${f1(h)}" rx="3" class="${g >= 0 ? 'up' : 'down'}${isKey ? ' cur' : ''}"/>${label}`;
  }).join('');
  const m = avg(vals);
  return card(`Sommeil · écart à ${SLEEP_TARGET} h`, `moy. <b class="${m < SLEEP_TARGET ? 'neg' : ''}">${fmtGap(m - SLEEP_TARGET)}</b>`,
    `<svg class="gr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Écart à ${SLEEP_TARGET} heures de sommeil sur 14 nuits, moyenne ${fmtHours(m)}">
      <text x="0" y="${base - ppH + 3}" class="ax">+1 h</text><text x="0" y="${base + ppH + 3}" class="ax">−1 h</text><text x="0" y="${base + 2 * ppH + 3}" class="ax">−2 h</text>
      <line x1="${x0 - 4}" x2="${W}" y1="${base}" y2="${base}" class="base"/>
      <text x="0" y="${base + 3}" class="ax strong">${SLEEP_TARGET} h</text>
      ${bars}
    </svg>
    <div class="heatkey left"><i class="up"></i> Plus de ${SLEEP_TARGET} h <i class="down"></i> Moins de ${SLEEP_TARGET} h</div>`);
}

// ---------- Tendances : eau (verre) et séances (pilules) ----------

function waterTile(key) {
  if (!isOn('water')) return '';
  const t = getState().targets;
  const d = getDay(key);
  const p = Math.max(0, Math.min(1, d.water / t.water));
  const topY = 79.6 - p * 70; // niveau du liquide dans le verre
  const halfTop = 22 - 4 * ((79.6 - topY) / 75.6); // le verre s'évase vers le haut
  const pills = lastDays(key, 7).map((x) => `<i class="${x.d.water >= t.water ? 'on' : hasDay(x.k) && x.d.water > 0 ? 'mid' : ''}"></i>`).join('');
  const ok = lastDays(key, 7).filter((x) => x.d.water >= t.water).length;
  return `<section class="card gcard watertile">
    <div class="sec-h"><h2>Eau</h2></div>
    <div class="glassrow">
      <svg width="54" height="84" viewBox="0 0 54 84" role="img" aria-label="Aujourd'hui ${frDec(d.water, 2)} litre sur ${frDec(t.water, 2)}">
        <path d="M5 4h44l-5 72a6 6 0 0 1-6 5H16a6 6 0 0 1-6-5z" class="glass"/>
        ${p > 0 ? `<path d="M${f1(27 - halfTop)} ${f1(topY)}h${f1(2 * halfTop)}l-3.6 ${f1(76 - topY)}a4 4 0 0 1-4 3.6H17a4 4 0 0 1-4-3.6z" class="liquid"/>` : ''}
      </svg>
      <div><b>${frDec(d.water, 2)} L</b><small>sur ${frDec(t.water, 2)} L</small></div>
    </div>
    <div class="pills" aria-label="${ok} jours sur 7 à l'objectif">${pills}</div>
  </section>`;
}

function sessionsTile(key) {
  if (!isOn('session')) return '';
  const curMonday = mondayOf(parseYmd(key));
  let done = 0; let planned = 0;
  const rows = [];
  for (let w = 3; w >= 0; w--) {
    const monday = addDays(curMonday, -7 * w);
    const wk = ymd(monday);
    const n = sessionsOfWeek(wk).length;
    const p = plannedSessions(wk);
    done += Math.min(n, p); planned += p;
    const slots = [];
    for (let i = 0; i < Math.max(n, p); i++) slots.push(`<i class="${i < n ? 'on' : w === 0 ? 'todo' : ''}"></i>`);
    rows.push(`<div class="srow"><span>S${isoWeek(monday)}</span><span class="slots">${slots.join('')}</span></div>`);
  }
  return `<section class="card gcard">
    <div class="sec-h"><h2>Séances</h2></div>
    ${rows.join('')}
    <small class="tilefoot">${done} sur ${planned} prévues</small>
  </section>`;
}

// ---------- Poids (une pesée par semaine) ----------

function weights(n) {
  const s = getState();
  return Object.keys(s.weeks).sort().filter((k) => s.weeks[k].weight != null).slice(-n)
    .map((k) => ({ k, v: getWeek(k).weight }));
}

function weightCurve() {
  if (!isOn('weight')) return '';
  const pts = weights(10);
  if (pts.length < 2) return '';
  const vals = pts.map((p) => p.v);
  let min = Math.min(...vals); let max = Math.max(...vals);
  if (max - min < 1) { max += 0.5; min -= 0.5; }
  const W = 326; const H = 118; const P = 12;
  const x = (i) => P + (i * (W - 2 * P)) / (pts.length - 1);
  const y = (v) => 18 + ((max - v) * (H - 36)) / (max - min);
  const line = pts.map((p, i) => `${f1(x(i))},${f1(y(p.v))}`).join(' ');
  const first = pts[0]; const last = pts[pts.length - 1];
  const delta = last.v - first.v;
  return card(`Poids · ${pts.length} pesées`, `<span class="chip2">${delta > 0 ? '+' : delta < 0 ? '−' : ''}${frDec(Math.abs(delta))} kg</span>`,
    `<svg class="gr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Poids des dernières semaines, de ${frDec(first.v)} à ${frDec(last.v)} kg">
      <polygon points="${f1(x(0))},${H} ${line} ${f1(x(pts.length - 1))},${H}" class="area"/>
      <polyline points="${line}" class="ln"/>
      <circle cx="${f1(x(0))}" cy="${f1(y(first.v))}" r="4" class="first"/>
      <circle cx="${f1(x(pts.length - 1))}" cy="${f1(y(last.v))}" r="5" class="last"/>
      <text x="${f1(x(0) + 6)}" y="${f1(Math.max(11, y(first.v) - 9))}" class="ax">${frDec(first.v)}</text>
      <text x="${f1(x(pts.length - 1) - 6)}" y="${f1(y(last.v) - 10)}" text-anchor="end" class="val">${frDec(last.v)} kg</text>
    </svg>`);
}

// Page Tendances : un graphe différent par donnée.
export function allTrends(key) {
  const tiles = [waterTile(key), sessionsTile(key)].filter(Boolean);
  return `${regularity(key)}${stepsCalendar(key)}${kcalBullets(key)}${sleepGap(key)}
    ${tiles.length ? `<div class="grid2 gtop">${tiles.join('')}</div>` : ''}
    ${weightCurve()}`;
}
