// Données de l'app Santé (iPhone).
// Le raccourci « ONI Santé » lit Santé et envoie les relevés à la fonction Supabase « sante »,
// qui range un chiffre par jour dans la table health_days. Ici, l'app lit ces lignes et
// les range dans ses journées. Règle : la dernière réception Santé gagne ; une correction
// à la main tient jusqu'à la réception suivante (le badge « Santé » disparaît alors).

import { HEALTH_SHORTCUT_NAME } from './config.js';
import { cloud, getClient, onPulled, refresh } from './cloud.js';
import { addDays, parseYmd, today, weekKey, ymd } from './dates.js';
import { emptyDay, emptyWeek, getState, update } from './store.js';

const WINDOW_DAYS = 21; // jours relus à chaque synchro
// Colonne de health_days -> champ de la journée.
const DAY_FIELDS = {
  steps: 'steps', kcal: 'kcal', water: 'water', sleep_h: 'sleep',
  protein: 'protein', carbs: 'carbs', fat: 'fat', active_kcal: 'activeKcal'
};
const BASE_COLS = 'day, steps, kcal, water, sleep_h, weight, updated_at';
const BILAN_COLS = 'protein, carbs, fat, active_kcal';
const ZERO_IS_EMPTY = ['water', 'kcal', 'protein', 'carbs', 'fat']; // un 0 de Santé = rien saisi
const DECIMALS = { water: 2, sleep: 2, protein: 1, carbs: 1, fat: 1 };

export const health = {
  status: 'unknown', // unknown | off | on | unavailable
  lastAt: null // dernière réception du raccourci
};

const keyName = () => `oni-habits:health-key:${cloud.user.id}`;
function localKey() { try { return cloud.user ? localStorage.getItem(keyName()) : null; } catch (e) { return null; } }
function setLocalKey(k) {
  try { if (!cloud.user) return; if (k) localStorage.setItem(keyName(), k); else localStorage.removeItem(keyName()); } catch (e) { /* rien */ }
}

// Range les lignes Santé dans les journées (et la pesée dans sa semaine). Renvoie true si quelque chose change.
export function applyHealthRows(s, rows) {
  let changed = false;
  const weighIns = {}; // semaine -> pesée du jour le plus récent
  for (const row of rows) {
    if (row.weight != null) {
      const wk = weekKey(parseYmd(row.day));
      if (!weighIns[wk] || weighIns[wk].day < row.day) weighIns[wk] = row;
    }
    const d = { ...emptyDay(), ...(s.days[row.day] || {}) };
    // Repère de la ligne déjà appliquée. Le suffixe « #bilan » fait relire une fois les lignes
    // qu'une version d'avant le bilan avait rangées sans les macros ni l'énergie active.
    const tag = `${row.updated_at}#bilan`;
    if (d.healthAt === tag) continue; // déjà appliquée : on garde une éventuelle correction
    const src = { ...(d.src || {}) };
    let touched = false;
    for (const [col, field] of Object.entries(DAY_FIELDS)) {
      if (row[col] == null) continue;
      const v = Number(row[col]);
      // Un 0 venu de Santé (eau, calories) veut dire « rien saisi » : on garde la saisie à la main.
      if (v === 0 && ZERO_IS_EMPTY.includes(field)) continue;
      const p = 10 ** (DECIMALS[field] || 0);
      d[field] = Math.round(v * p) / p;
      src[field] = 'sante';
      touched = true;
    }
    if (!touched) continue;
    d.src = src;
    d.healthAt = tag;
    s.days[row.day] = d;
    changed = true;
  }
  for (const [wk, row] of Object.entries(weighIns)) {
    const w = { ...emptyWeek(), ...(s.weeks[wk] || {}) };
    const tag = `${row.day}@${row.updated_at}`;
    if (w.healthAt === tag) continue;
    w.weight = Math.round(Number(row.weight) * 10) / 10;
    w.src = { ...(w.src || {}), weight: 'sante' };
    w.healthAt = tag;
    s.weeks[wk] = w;
    changed = true;
  }
  return changed;
}

// Relit les données Santé du compte et l'état de la clé.
export async function pullHealth() {
  if (!cloud.user) return;
  const c = await getClient();
  const since = ymd(addDays(today(), -WINDOW_DAYS));
  const rowsOf = (cols) => c.from('health_days').select(cols).eq('user_id', cloud.user.id).gte('day', since).order('day');
  let [rowsRes, statusRes] = await Promise.all([rowsOf(`${BASE_COLS}, ${BILAN_COLS}`), c.rpc('health_key_status')]);
  // Colonnes du bilan pas encore ajoutées dans Supabase (sante.sql pas relancé) : on lit l'essentiel.
  if (rowsRes.error) rowsRes = await rowsOf(BASE_COLS);
  if (rowsRes.error || statusRes.error) {
    health.status = 'unavailable'; // tables pas encore installées dans Supabase
    refresh();
    return;
  }
  const st = Array.isArray(statusRes.data) ? statusRes.data[0] : statusRes.data;
  health.status = st ? 'on' : 'off';
  health.lastAt = st && st.last_used_at ? new Date(st.last_used_at) : null;
  if (!st) setLocalKey(null); // clé révoquée depuis un autre téléphone

  const rows = rowsRes.data || [];
  const cur = getState();
  const dry = { days: { ...cur.days }, weeks: { ...cur.weeks } };
  if (rows.length && applyHealthRows(dry, rows)) update((s) => { applyHealthRows(s, rows); });
  refresh();
}

// Lance le raccourci en lui passant la clé (il la garde pour ses prochains lancements).
let waitingShortcut = false;
function openShortcut(key) {
  waitingShortcut = true;
  location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(HEALTH_SHORTCUT_NAME)}&input=text&text=${encodeURIComponent(key)}`;
}

// Première connexion (ou nouveau téléphone) : nouvelle clé, l'ancienne cesse de marcher.
export async function connectHealth() {
  if (!cloud.user) throw new Error('non connecté');
  const c = await getClient();
  const { data, error } = await c.rpc('health_new_key');
  if (error || !data) throw error || new Error('clé non créée');
  setLocalKey(data);
  health.status = 'on';
  health.lastAt = null;
  refresh();
  openShortcut(data);
}

export async function syncHealth() {
  const k = localKey();
  if (!k) return connectHealth();
  openShortcut(k);
}

export async function disconnectHealth() {
  const c = await getClient();
  const { error } = await c.rpc('health_revoke_key');
  if (error) throw error;
  setLocalKey(null);
  health.status = 'off';
  health.lastAt = null;
  refresh();
}

export const healthConnectedHere = () => !!localKey();

// Retour depuis l'app Raccourcis : on relit tout de suite, puis une fois l'envoi sûrement arrivé.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !waitingShortcut) return;
  waitingShortcut = false;
  pullHealth().catch(() => {});
  setTimeout(() => pullHealth().catch(() => {}), 5000);
});

onPulled(pullHealth);
