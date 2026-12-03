// Bilan du jour (« Daily Lock In ») : le récap demandé par le coach.
// Un seul calcul (recap) sert à l'écran et à l'image partagée en story.
//
// Score /100 : chaque ligne vaut de 0 à 1 selon son écart à l'objectif, puis on fait la moyenne.
//  - « au moins » (pas, sommeil, protéines, eau) : valeur / objectif, plafonné à 1 ;
//  - calories : 1 dans la fourchette, sinon on perd l'écart relatif à la borne la plus proche ;
//  - glucides, lipides : on perd l'écart relatif à la cible, au-dessus comme en dessous.
// Une ligne sans valeur vaut 0 : le bilan compte ce qui a été fait et renseigné.

import { daysBetween, mondayOf, parseYmd, pad, today, weekKey, ymd } from './dates.js';
import { getDay, getState, isOn } from './store.js';
import { MACRO_NEAR, sessionsOfWeek } from './xp.js';
import { SLEEP_TARGET } from './stats.js';
import { cloud } from './cloud.js';
import { health } from './sante.js';
import { esc, fr, frDec, icon } from './ui.js';

const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const NEAR = MACRO_NEAR; // glucides et lipides : ± 5 % de la cible = dans le vert (et +20 XP si les 3 le sont)

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const signed = (n, txt) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${txt}`;

function hm(h) {
  const m = Math.round(h * 60);
  const mm = m % 60;
  return mm ? `${Math.floor(m / 60)} h ${pad(mm)}` : `${Math.floor(m / 60)} h`;
}
function gapMin(h) {
  const m = Math.round(h * 60);
  const a = Math.abs(m);
  return signed(m, a >= 60 ? hm(a / 60) : `${a} min`);
}

// Ligne « au moins » : vert dès l'objectif atteint.
function atLeast(label, v, target, show, delta, unit = '') {
  if (v == null) return { label, value: `— / ${show(target)}${unit}`, pct: 0, state: 'none', delta: 'not logged', pts: 0 };
  const ok = v >= target;
  return { label, value: `${show(v)} / ${show(target)}${unit}`, pct: clamp01(v / target), state: ok ? 'ok' : 'warn', delta: delta(v - target), pts: clamp01(v / target) };
}

// Ligne « au plus près » (glucides, lipides) : vert à ± 5 %.
function near(label, v, target, unit) {
  const show = (x) => `${frDec(x)} ${unit}`;
  if (v == null) return { label, value: `— / ${fr(target)} ${unit}`, pct: 0, state: 'none', delta: 'not logged', pts: 0 };
  const gap = v - target;
  return {
    label,
    value: `${frDec(v)} / ${fr(target)} ${unit}`,
    pct: clamp01(v / target),
    state: Math.abs(gap) <= target * NEAR ? 'ok' : 'warn',
    delta: signed(gap, show(Math.abs(Math.round(gap * 10) / 10))),
    pts: clamp01(1 - Math.abs(gap) / target)
  };
}

// Calories : une fourchette (ou une valeur si min = max).
function calories(v, min, max) {
  const target = min === max ? fr(max) : `${fr(min)}–${fr(max)}`;
  if (v == null) return { label: 'CALORIES', value: `— / ${target} kcal`, pct: 0, state: 'none', delta: 'not logged', pts: 0 };
  let gap = 0;
  if (v < min) gap = v - min;
  if (v > max) gap = v - max;
  const bound = gap < 0 ? min : max;
  return {
    label: 'CALORIES',
    value: `${fr(v)} / ${target} kcal`,
    pct: clamp01(v / max),
    state: gap === 0 ? 'ok' : 'warn',
    delta: gap === 0 ? (min === max ? 'on target' : 'in range') : signed(gap, `${fr(Math.abs(gap))} kcal`),
    pts: clamp01(1 - Math.abs(gap) / bound)
  };
}

// Semaine du suivi : 1 la semaine du début (réglable dans Mes objectifs).
export function programWeek(key) {
  const s = getState();
  const start = mondayOf(parseYmd(s.programStart || s.createdAt || key));
  return Math.max(1, Math.floor(daysBetween(start, mondayOf(parseYmd(key))) / 7) + 1);
}

export function recap(key) {
  const s = getState();
  const t = s.targets;
  const d = getDay(key);
  const rows = [];

  if (isOn('steps')) rows.push(atLeast('STEPS', d.steps, t.steps, (x) => fr(x), (g) => signed(g, `${fr(Math.abs(g))} pas`)));
  if (isOn('sleep')) {
    const r = atLeast('SLEEP', d.sleep, SLEEP_TARGET, hm, gapMin);
    if (r.state === 'warn' && Math.round((SLEEP_TARGET - d.sleep) * 60) === 0) r.state = 'ok';
    rows.push(r);
  }
  if (isOn('kcal')) rows.push(calories(d.kcal, t.kcalMin, t.kcalMax));
  if (isOn('macros')) {
    if (t.protein) rows.push(atLeast('PROTEIN', d.protein, t.protein, frDec, (g) => signed(g, `${frDec(Math.abs(Math.round(g * 10) / 10))} g`), ' g'));
    if (t.carbs) rows.push(near('CARBS', d.carbs, t.carbs, 'g'));
    if (t.fat) rows.push(near('FAT', d.fat, t.fat, 'g'));
  }
  if (isOn('water')) {
    const w = d.water > 0 ? d.water : null;
    rows.push(atLeast('WATER', w, t.water, (x) => frDec(x, 2), (g) => signed(g, `${frDec(Math.abs(g), 2)} L`), ' L'));
  }

  const score = rows.length ? Math.round((rows.reduce((a, r) => a + r.pts, 0) / rows.length) * 100) : null;
  const status = score == null ? null
    : score >= 90 ? { label: 'LOCKED IN', cls: 'ok' }
      : score >= 75 ? { label: 'ON TRACK', cls: 'ok' }
        : score >= 50 ? { label: 'SLIPPING', cls: 'warn' }
          : { label: 'OFF TRACK', cls: 'bad' };

  const week = programWeek(key);
  let training = null;
  if (isOn('session')) {
    if (d.session === 'done') {
      const n = sessionsOfWeek(weekKey(parseYmd(key))).indexOf(key) + 1;
      training = { label: 'TRAINING DAY', cls: 'ok', sub: `W${week} · T${n}` };
    } else if (d.session === 'rest') {
      training = { label: 'REST DAY', cls: 'rest', sub: `W${week} · REST` };
    } else {
      training = { label: 'NOT LOGGED', cls: 'warn', sub: `W${week}` };
    }
  }

  const sync = health.status === 'on' && health.lastAt ? health.lastAt : cloud.lastSync;
  const date = parseYmd(key);
  return {
    key,
    date: `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`,
    sub: `WEEK ${pad(week)} · ${WEEKDAYS[date.getDay()]}`,
    score,
    status,
    rows,
    active: d.activeKcal != null ? `${fr(d.activeKcal)} kcal` : '—',
    training,
    sync: sync ? `${pad(sync.getHours())}:${pad(sync.getMinutes())}` : null
  };
}

// ---------- Écran ----------

const syncIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4"/></svg>';

// `edit` : lien du crayon (ma carte sur l'accueil) ; absent pour la carte d'un autre athlète.
export function lockInCard(r, { edit } = {}) {
  const rows = r.rows.map((x) => `<div class="li-row">
      <div class="li-top"><span>${x.label}</span><b>${esc(x.value)}</b></div>
      <span class="li-bar ${x.state}"><i style="width:${(x.pct * 100).toFixed(1)}%"></i></span>
      <small class="${x.state}">${esc(x.delta)}</small>
    </div>`).join('');
  return `<article class="lockin" aria-label="Bilan du ${esc(r.date)}${r.score != null ? `, score ${r.score} sur 100` : ''}">
    <div class="li-head"><span class="logo">ONI<b>.</b></span><span class="li-date">${esc(r.date)}${edit ? `<a class="li-edit" href="${edit}" aria-label="Modifier mes données du jour">${icon.edit()}</a>` : ''}</span></div>
    <h2 class="li-title">DAILY LOCK IN</h2>
    <div class="li-sub">${esc(r.sub)}</div>
    <hr>
    ${r.score != null ? `<div class="li-k">DAILY SCORE</div>
    <div class="li-score"><b class="${r.status.cls}">${r.score}</b><span>/ 100</span><em class="${r.status.cls}">${r.status.label}</em></div>
    ${rows}` : '<p class="hint">Active au moins une routine pour avoir un score.</p>'}
    <hr>
    <div class="li-foot">
      <div><div class="li-k">ACTIVE ENERGY</div><b class="li-big">${esc(r.active)}</b></div>
      ${r.training ? `<div><div class="li-k">TRAINING STATUS</div><b class="li-big ${r.training.cls}">${r.training.label}</b><small>${esc(r.training.sub)}</small></div>` : ''}
    </div>
    ${r.sync ? `<div class="li-sync">${syncIcon} LAST SYNC · ${r.sync}</div>` : ''}
    <div class="li-motto"><b>DISCIPLINE OVER MOTIVATION.</b><span>ONI COACHING · DAILY ACCOUNTABILITY</span></div>
  </article>`;
}

export function bilanView(key) {
  const isToday = key === ymd(today());
  const canPrev = daysBetween(parseYmd(key), today()) < 30;
  const back = isToday ? '#/jour' : `#/jour/${key}`;
  return `<header class="top">
      <a class="iconbtn" href="${back}" aria-label="Retour">${icon.back()}</a>
      <div class="head-txt"><div class="kicker">${isToday ? 'Aujourd’hui' : esc(recap(key).date)}</div><h1 class="title">Bilan du jour</h1></div>
      <div class="headnav">
        <button type="button" class="iconbtn sm" data-act="bilan-prev" aria-label="Jour précédent"${canPrev ? '' : ' disabled'}>${icon.prev()}</button>
        <button type="button" class="iconbtn sm" data-act="bilan-next" aria-label="Jour suivant"${isToday ? ' disabled' : ''}>${icon.next()}</button>
      </div>
    </header>
    <main class="main">
      ${lockInCard(recap(key))}
      <button type="button" class="btn" data-act="bilan-share">${icon.share()} Partager en story</button>
      <a class="btn ghost" href="#/saisie/${key}">Compléter ma journée</a>
    </main>`;
}

// Petit lien de l'accueil : score du jour et accès au bilan.
export function bilanLink(key) {
  const r = recap(key);
  if (r.score == null) return '';
  return `<a class="bilanlink" href="#/bilan/${key}">
    <span class="k">Bilan du jour<br><b>Daily lock in</b></span>
    <span class="sc ${r.status.cls}">${r.score}<small>/100</small></span>
    <span class="go">${icon.next()}</span>
  </a>`;
}

// ---------- Image pour la story (1080 × 1920) ----------
// Dessinée au canvas avec la même mise en page que l'écran, centrée dans la zone
// que les stories Instagram ne recouvrent pas (haut et bas réservés au profil et à la réponse).

const C = {
  bg: '#0A0A0A', card: '#120A0A', line: '#2A1418', track: '#2A1418', fg: '#F4F0F0', muted: '#A99D9F',
  ok: '#5BD69A', warn: '#F2B33D', bad: '#E8505C', red: '#DD2230', redText: '#E8505C', rest: '#F4F0F0'
};
const FONT = 'Montserrat, system-ui, -apple-system, sans-serif';
const NUM = "'Bebas Neue', Impact, sans-serif";

async function fontsReady() {
  if (!document.fonts || !document.fonts.load) return;
  await Promise.all([
    `italic 900 26px Montserrat`, `900 22px Montserrat`, `800 14px Montserrat`, `700 14px Montserrat`, `600 12px Montserrat`, `44px 'Bebas Neue'`
  ].map((f) => document.fonts.load(f).catch(() => {})));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { font, color, align = 'left', spacing = 0 }) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(str, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

const stateColor = (s) => (s === 'ok' ? C.ok : s === 'warn' ? C.warn : s === 'bad' ? C.bad : s === 'rest' ? C.rest : C.muted);

export function drawStory(r) {
  const W = 400; const P = 22; const ROW = 60;
  const H = 222 + r.rows.length * ROW + 186 + (r.training ? 24 : 0) + (r.sync ? 38 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, 1080, 1920);
  // Lueur rouge discrète derrière la carte.
  const glow = ctx.createRadialGradient(540, 960, 80, 540, 960, 900);
  glow.addColorStop(0, 'rgba(204,31,45,0.16)');
  glow.addColorStop(1, 'rgba(204,31,45,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1920);

  const k = Math.min(940 / W, 1460 / H);
  ctx.save();
  ctx.translate((1080 - W * k) / 2, (1920 - H * k) / 2);
  ctx.scale(k, k);
  roundRect(ctx, 0, 0, W, H, 20);
  ctx.fillStyle = C.card; ctx.fill();
  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();

  const R = W - P;
  text(ctx, 'ONI', P, 46, { font: `italic 900 28px ${FONT}`, color: C.fg, spacing: -1 });
  ctx.font = `italic 900 28px ${FONT}`;
  const oniW = ctx.measureText('ONI').width - 3;
  text(ctx, '.', P + oniW, 46, { font: `900 28px ${FONT}`, color: C.red });
  text(ctx, r.date, R, 44, { font: `600 15px ${FONT}`, color: C.fg, align: 'right' });
  text(ctx, 'DAILY LOCK IN', P, 86, { font: `900 22px ${FONT}`, color: C.fg });
  text(ctx, r.sub, P, 108, { font: `600 11px ${FONT}`, color: C.muted, spacing: 1 });
  const hr = (y, color = C.line) => { ctx.fillStyle = color; ctx.fillRect(P, y, W - 2 * P, 1); };
  hr(126);

  let y = 152;
  if (r.score != null) {
    text(ctx, 'DAILY SCORE', P, y, { font: `600 11px ${FONT}`, color: C.muted, spacing: 1 });
    const sc = stateColor(r.status.cls);
    text(ctx, String(r.score), P, y + 48, { font: `48px ${NUM}`, color: sc });
    ctx.font = `48px ${NUM}`;
    const sw = ctx.measureText(String(r.score)).width;
    text(ctx, '/ 100', P + sw + 8, y + 46, { font: `600 16px ${FONT}`, color: C.fg });
    text(ctx, r.status.label, R, y + 46, { font: `700 13px ${FONT}`, color: sc, align: 'right', spacing: 0.5 });
    y += 70;
    for (const row of r.rows) {
      text(ctx, row.label, P, y + 14, { font: `700 13px ${FONT}`, color: C.fg, spacing: 0.3 });
      text(ctx, row.value, R, y + 14, { font: `600 13px ${FONT}`, color: C.fg, align: 'right' });
      roundRect(ctx, P, y + 24, W - 2 * P, 6, 3); ctx.fillStyle = C.track; ctx.fill();
      if (row.pct > 0) { roundRect(ctx, P, y + 24, Math.max(6, (W - 2 * P) * row.pct), 6, 3); ctx.fillStyle = stateColor(row.state); ctx.fill(); }
      text(ctx, row.delta, P, y + 48, { font: `600 11.5px ${FONT}`, color: stateColor(row.state) });
      y += ROW;
    }
  }
  hr(y + 6);
  y += 38;
  text(ctx, 'ACTIVE ENERGY', P, y, { font: `600 11px ${FONT}`, color: C.muted, spacing: 0.8 });
  text(ctx, r.active, P, y + 32, { font: `700 22px ${FONT}`, color: C.fg });
  const col2 = P + (W - 2 * P) / 2;
  if (r.training) {
    text(ctx, 'TRAINING STATUS', col2, y, { font: `600 11px ${FONT}`, color: C.muted, spacing: 0.8 });
    text(ctx, r.training.label, col2, y + 32, { font: `700 20px ${FONT}`, color: stateColor(r.training.cls) });
    text(ctx, r.training.sub, col2 + 2, y + 56, { font: `600 12px ${FONT}`, color: C.muted });
  }
  y += r.training ? 80 : 56;
  if (r.sync) {
    y += 14;
    text(ctx, `LAST SYNC · ${r.sync}`, W / 2, y, { font: `600 11.5px ${FONT}`, color: C.muted, align: 'center', spacing: 0.5 });
    y += 24;
  }
  hr(y, C.redText);
  text(ctx, 'DISCIPLINE OVER MOTIVATION.', W / 2, y + 40, { font: `800 16px ${FONT}`, color: C.fg, align: 'center', spacing: 0.3 });
  text(ctx, 'ONI COACHING · DAILY ACCOUNTABILITY', W / 2, y + 64, { font: `600 11px ${FONT}`, color: C.redText, align: 'center', spacing: 0.3 });
  ctx.restore();
  return canvas;
}

// Image prête à l'avance : sur iPhone, le partage doit partir tout de suite après le toucher.
let ready = { sig: null, file: null };
let pending = null;

export async function prepareStory(key) {
  const r = recap(key);
  const sig = JSON.stringify(r);
  if (ready.sig === sig) return ready.file;
  if (pending && pending.sig === sig) return pending.p;
  const p = (async () => {
    await fontsReady();
    const canvas = drawStory(r);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) return null;
    const file = new File([blob], `oni-bilan-${key}.png`, { type: 'image/png' });
    ready = { sig, file };
    return file;
  })();
  pending = { sig, p };
  return p;
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Partage : feuille de partage du téléphone (Instagram → Story), sinon téléchargement de l'image.
// Renvoie 'shared' | 'downloaded' | 'cancelled' | 'retry'.
export async function shareStory(key) {
  const sig = JSON.stringify(recap(key));
  const instant = ready.sig === sig ? ready.file : null;
  const file = instant || await prepareStory(key);
  if (!file) throw new Error('image non créée');
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      if (e && e.name === 'NotAllowedError' && !instant) return 'retry'; // image pas prête au moment du toucher
      throw e;
    }
  }
  download(file);
  return 'downloaded';
}
