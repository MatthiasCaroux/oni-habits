// Onglet Social : chaque athlète connecté publie sa ligne (prénom, niveau, XP, XP de la semaine,
// série, bilan du jour) dans la table social_profiles (supabase/social.sql), et voit celles des autres.

import { addDays, parseYmd, today, ymd } from './dates.js';
import { getState, subscribe } from './store.js';
import { dayScore, levelOf, streaks, totalXp, weekKeyOfToday, weekScore } from './xp.js';
import { recap } from './bilan.js';
import { cloud, getClient, onPulled, refresh } from './cloud.js';

const TABLE = 'social_profiles';
const PUBLISH_DELAY = 4000; // on attend la fin d'une série de saisies
const STALE = 60 * 1000; // la liste se relit au plus une fois par minute (sauf « Actualiser »)

export const social = {
  status: 'idle', // idle | loading | ok | off (table absente) | error
  list: [],
  loadedAt: 0,
  triedAt: 0
};

// ---------- Ma ligne ----------

export function weekXp() {
  const wk = weekKeyOfToday();
  const end = ymd(today());
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const k = ymd(addDays(parseYmd(wk), i));
    if (k > end) break;
    if (getState().days[k]) sum += dayScore(k).total;
  }
  return sum + weekScore(wk).total;
}

function myRow() {
  const s = getState();
  const xp = totalXp();
  const key = ymd(today());
  return {
    user_id: cloud.user.id,
    name: String(s.profile.name || 'Athlète').trim().slice(0, 40) || 'Athlète',
    level: levelOf(xp).level,
    xp: Math.round(xp),
    week_key: weekKeyOfToday(),
    week_xp: Math.round(weekXp()),
    streak: streaks().current,
    card: s.days[key] ? recap(key) : null,
    card_day: s.days[key] ? key : null
  };
}

let timer = null;
let lastSent = '';

export async function publishSocial() {
  if (!cloud.user || !getState().profile || social.status === 'off') return;
  const row = myRow();
  const sig = JSON.stringify(row);
  if (sig === lastSent) return;
  const c = await getClient();
  const { error } = await c.from(TABLE).upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) {
    if (/relation|does not exist|schema cache/i.test(error.message || '')) social.status = 'off';
    console.warn('Social : publication impossible', error.message);
    return;
  }
  lastSent = sig;
  // Ma ligne dans la liste affichée, sans attendre la prochaine lecture.
  const i = social.list.findIndex((p) => p.user_id === row.user_id);
  if (i >= 0) social.list[i] = { ...social.list[i], ...row };
}

function schedulePublish() {
  clearTimeout(timer);
  timer = setTimeout(() => publishSocial().catch(() => {}), PUBLISH_DELAY);
}

subscribe(schedulePublish);
onPulled(schedulePublish);

// ---------- Les autres ----------

export async function loadSocial(force = false) {
  if (!cloud.user || social.status === 'loading') return;
  // Une lecture par minute au plus, réussie ou non (sinon un échec relancerait la lecture à chaque affichage).
  if (!force && (social.status === 'off' || Date.now() - social.triedAt < STALE)) return;
  social.triedAt = Date.now();
  social.status = 'loading';
  refresh();
  try {
    await publishSocial().catch(() => {});
    const c = await getClient();
    const { data, error } = await c.from(TABLE)
      .select('user_id, name, level, xp, week_key, week_xp, streak, card, card_day, updated_at')
      .order('xp', { ascending: false }).limit(300);
    if (error) {
      social.status = /relation|does not exist|schema cache/i.test(error.message || '') ? 'off' : 'error';
    } else {
      social.list = data || [];
      social.status = 'ok';
      social.loadedAt = Date.now();
    }
  } catch (e) {
    social.status = 'error';
  }
  refresh();
}

// Classements : niveau (XP totale) ou semaine (XP gagnée depuis lundi).
export function ranking(tab) {
  const wk = weekKeyOfToday();
  const wxp = (p) => (p.week_key === wk ? p.week_xp || 0 : 0);
  const list = social.list.slice();
  if (tab === 'semaine') list.sort((a, b) => wxp(b) - wxp(a) || (b.xp || 0) - (a.xp || 0));
  else list.sort((a, b) => (b.xp || 0) - (a.xp || 0));
  return list.map((p) => ({ ...p, weekXp: wxp(p) }));
}

export const findAthlete = (id) => social.list.find((p) => p.user_id === id) || null;

// La carte vient d'un autre téléphone : on ne garde que des valeurs attendues avant de l'afficher.
const LABELS = ['STEPS', 'SLEEP', 'CALORIES', 'PROTEIN', 'CARBS', 'FAT', 'WATER'];
const STATES = ['ok', 'warn', 'none', 'bad', 'rest'];
const STATUS = ['LOCKED IN', 'ON TRACK', 'SLIPPING', 'OFF TRACK'];
const TRAINING = ['TRAINING DAY', 'REST DAY', 'NOT LOGGED'];
const str = (v, n = 40) => String(v == null ? '' : v).slice(0, n);
const pick = (v, list, def) => (list.includes(v) ? v : def);

export function safeCard(c) {
  if (!c || typeof c !== 'object') return null;
  const score = Number.isFinite(c.score) ? Math.max(0, Math.min(100, Math.round(c.score))) : null;
  return {
    date: str(c.date, 12),
    sub: str(c.sub, 40),
    score,
    status: score == null || !c.status ? null
      : { label: pick(c.status.label, STATUS, 'ON TRACK'), cls: pick(c.status.cls, STATES, 'ok') },
    rows: (Array.isArray(c.rows) ? c.rows : []).slice(0, 10).filter((r) => r && LABELS.includes(r.label)).map((r) => ({
      label: r.label,
      value: str(r.value, 40),
      pct: Number.isFinite(r.pct) ? Math.max(0, Math.min(1, r.pct)) : 0,
      state: pick(r.state, STATES, 'none'),
      delta: str(r.delta, 30)
    })),
    active: str(c.active, 20),
    training: c.training && typeof c.training === 'object'
      ? { label: pick(c.training.label, TRAINING, 'NOT LOGGED'), cls: pick(c.training.cls, STATES, 'warn'), sub: str(c.training.sub, 20) }
      : null,
    sync: /^\d{2}:\d{2}$/.test(c.sync || '') ? c.sync : null
  };
}

// Score du jour d'un athlète, seulement si sa carte est bien celle d'aujourd'hui.
export function todayScore(p) {
  if (!p.card || p.card_day !== ymd(today())) return null;
  const c = safeCard(p.card);
  return c && c.score != null ? { score: c.score, cls: c.status ? c.status.cls : 'ok' } : null;
}
