// @ts-nocheck
// Fonction « sante » (Supabase Edge Function).
// Reçoit les relevés de l'app Santé envoyés par le raccourci iPhone « ONI Santé »,
// calcule les chiffres de chaque jour et les range dans la table health_days (supabase/sante.sql).
//
// Appel : POST, en-tête « x-oni-key: oni_… » (la clé Santé du compte, créée depuis l'app),
// corps JSON : { "steps": …, "kcal": …, "water": …, "sleep": …, "weight": …,
//                "protein": …, "carbs": …, "fat": … }.
// Chaque liste est soit un tableau d'objets { start, end, value, unit },
// soit un texte avec une ligne par relevé : « début|fin|valeur|unité ».
// Les dates sont au format ISO 8601 avec le décalage horaire (2026-11-24T07:12:00+01:00) :
// la date et l'heure locales de l'athlète se lisent directement dedans.
//
// « Verify JWT » doit être désactivé : la fonction vérifie elle-même la clé.
// Aucun secret à ajouter (SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase).

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const MAX_BODY = 1024 * 1024; // octets (les pas bruts de 15 jours pèsent ~100 à 300 Ko)
const MAX_ITEMS = 6000; // relevés par liste
const VERSION = 'sommeil-1'; // renvoyée au raccourci : prouve quelle version tourne
// Jours passés acceptés. Le raccourci demande « les 15 derniers jours », une fenêtre glissante :
// son jour le plus ancien n'est reçu qu'en partie. On garde 14 jours (aujourd'hui compris, marge
// d'un jour pour l'écart UTC / heure locale) : ce jour partiel est écarté au lieu d'écraser le bon total.
const DAYS_BACK = 13;
// Énergie active : relevés bruts sur « les 3 derniers jours » (très nombreux, montre + iPhone).
// Même logique de fenêtre glissante : on ne garde qu'aujourd'hui et hier, le jour le plus ancien est partiel.
const ACTIVE_DAYS_BACK = 1;
const MIN_GAP_MS = 5000; // un envoi toutes les 5 s au plus par compte

// calcul:start
// Tout ce qui suit jusqu'à « calcul:end » ne dépend ni de Deno ni de Supabase (testable à part).

const LIMITS = {
  steps: [0, 100000], kcal: [0, 15000], water: [0, 15], sleep_h: [0, 16], weight: [20, 400],
  protein: [0, 1000], carbs: [0, 2000], fat: [0, 1000], active_kcal: [0, 10000]
};
const ISO = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

// « 8 123 », « 72,4 », « 1.5 », « 8 123 pas » -> nombre (le premier nombre trouvé).
function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const m = /-?\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?/.exec(v);
  if (!m) return null;
  const n = Number(m[0].replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const pad2 = (n) => String(n).padStart(2, '0');
const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.]/g, '');
// Mois en toutes lettres (français et anglais) -> numéro.
const MONTHS = [
  ['janv', 'jan'], ['fevr', 'feb'], ['mars', 'mar'], ['avr', 'apr'], ['mai', 'may'], ['juin', 'jun'],
  ['juil', 'jul'], ['aout', 'aug'], ['sept', 'sep'], ['oct'], ['nov'], ['dec']
];
function monthOf(word) {
  const w = plain(word);
  if (w.length < 3) return null;
  const i = MONTHS.findIndex((names) => names.some((p) => w.startsWith(p) || p.startsWith(w)));
  return i < 0 ? null : i + 1;
}
// Date sans décalage horaire : lue comme une heure locale (les durées restent justes).
function naive(y, mo, d, h = 0, mi = 0) {
  y = Number(y); mo = Number(mo); d = Number(d); h = Number(h); mi = Number(mi);
  if (y < 100) y += 2000;
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h >= 0 && h <= 23 && mi >= 0 && mi <= 59)) return null;
  return { day: `${y}-${pad2(mo)}-${pad2(d)}`, hour: h, t: Date.UTC(y, mo - 1, d, h, mi) };
}
function to24(h, ampm) {
  h = Number(h);
  if (!ampm) return h;
  const pm = /p/i.test(ampm);
  return h === 12 ? (pm ? 12 : 0) : pm ? h + 12 : h;
}

// Date -> { day: 'AAAA-MM-JJ' local, hour: heure locale, t: instant en ms }.
// Formats acceptés : ISO 8601 (avec ou sans décalage), 25/11/2026 [10:22],
// 25 nov. 2026 [à 10:22], mercredi 25 novembre 2026, Nov 25, 2026 [at 10:22 AM].
function readDate(s) {
  if (typeof s !== 'string') return null;
  const x = s.trim();
  if (!x) return null;
  let m = ISO.exec(x);
  if (m) {
    const t = Date.parse(x);
    return Number.isNaN(t) ? null : { day: m[1], hour: Number(m[2]), t };
  }
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(x);
  if (m) return naive(m[1], m[2], m[3], m[4] || 0, m[5] || 0);
  m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:\D+?(\d{1,2})\s*[:h]\s*(\d{2}))?/.exec(x);
  if (m) return naive(m[3], m[2], m[1], m[4] || 0, m[5] || 0);
  m = /(\d{1,2})(?:er)?\s+([A-Za-zÀ-ÿ.]+)\s+(\d{4})(?:\D+?(\d{1,2})\s*[:h]\s*(\d{2}))?/.exec(x);
  if (m && monthOf(m[2])) return naive(m[3], monthOf(m[2]), m[1], m[4] || 0, m[5] || 0);
  m = /([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})(?:\D+?(\d{1,2}):(\d{2})\s*([AaPp][Mm])?)?/.exec(x);
  if (m && monthOf(m[1])) return naive(m[3], monthOf(m[1]), m[2], m[4] ? to24(m[4], m[6]) : 0, m[5] || 0);
  return null;
}

function addDay(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Liste reçue (tableau ou texte) -> [{ start, end, value, unit }].
function readList(input) {
  if (input == null || input === '') return [];
  let rows;
  if (Array.isArray(input)) {
    rows = input.map((r) => (r && typeof r === 'object' ? { ...r, raw: r.raw || JSON.stringify(r) } : { value: r, raw: String(r) }));
  } else if (typeof input === 'string') {
    rows = input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const [start, end, value, unit] = l.split('|').map((x) => (x || '').trim());
      return { start, end, value, unit, raw: l };
    });
  } else {
    return [];
  }
  return rows.slice(0, MAX_ITEMS);
}

// Conversions vers les unités de l'app.
// Les unités peuvent arriver abrégées ou en toutes lettres (« mL », « millilitres »…).
function kcalOf(value, unit) {
  const u = plain(unit || '');
  return /kj|kilojoule/.test(u) ? value / 4.184 : value;
}
function litresOf(value, unit) {
  const u = plain(unit || '').replace(/\s/g, '');
  if (/^ml$|millilit/.test(u)) return value / 1000;
  if (/^cl$|centilit/.test(u)) return value / 100;
  if (/oz|once|ounce/.test(u)) return value * 0.0295735;
  if (/^(l|litres?|liters?)$/.test(u)) return value;
  if (value > 20) return value / 1000; // unité inconnue et grand nombre : des millilitres
  return value;
}
// Macros : en grammes (Santé peut aussi donner des mg ou des kg selon l'appli de nutrition).
function gramsOf(value, unit) {
  const u = plain(unit || '').replace(/\s/g, '');
  if (/^mg$|milligram/.test(u)) return value / 1000;
  if (/^kg$|kilogram/.test(u)) return value * 1000;
  if (/oz|once|ounce/.test(u)) return value * 28.3495;
  return value;
}
function kgOf(value, unit) {
  const u = plain(unit || '');
  if (/lb|livre|pound/.test(u)) return value * 0.453592;
  if (/^g$|^grammes?$|^grams?$/.test(u)) return value / 1000;
  return value;
}

// Pas, calories, eau : le raccourci les groupe par jour (Santé enlève alors les doublons
// iPhone + montre). S'il en envoie plusieurs pour un même jour, on les additionne.
function dailySums(list, convert) {
  const out = {};
  const rows = readList(list);
  const bad = [];
  for (const r of rows) {
    const d = readDate(r.start) || readDate(r.end);
    const v = toNumber(r.value);
    if (!d || v == null || v < 0) { bad.push(r.raw); continue; }
    out[d.day] = (out[d.day] || 0) + convert(v, r.unit);
  }
  return { out, ignored: bad.length, rows, bad };
}

// Sommeil : on additionne le temps endormi de la nuit qui se termine ce jour-là.
// Un relevé qui finit après 18 h compte pour la nuit suivante. Les relevés qui se
// chevauchent (montre + iPhone) ne comptent qu'une fois. « Éveillé » et « Au lit »
// ne comptent pas, sauf s'il n'y a que « Au lit » (iPhone seul, sans montre).
const AWAKE = /(awake|éveill|eveill|réveil|reveil)/i;
const IN_BED = /(in ?bed|au lit|couch)/i;

function sleepHours(list) {
  const asleep = {};
  const inBed = {};
  const rows = readList(list);
  const bad = [];
  for (const r of rows) {
    const s = readDate(r.start);
    const e = readDate(r.end);
    if (!s || !e || e.t <= s.t || e.t - s.t > 16 * 3600e3) { bad.push(r.raw); continue; }
    const label = String(r.value == null ? '' : r.value);
    if (AWAKE.test(label)) continue;
    const day = e.hour >= 18 ? addDay(e.day, 1) : e.day;
    const bucket = IN_BED.test(label) ? inBed : asleep;
    (bucket[day] = bucket[day] || []).push([s.t, e.t]);
  }
  const out = {};
  const days = new Set([...Object.keys(asleep), ...Object.keys(inBed)]);
  for (const day of days) {
    const spans = asleep[day] || inBed[day];
    out[day] = unionMs(spans) / 3600e3;
  }
  // Liste coupée à MAX_ITEMS (des milliers de morceaux) : la nuit la plus ancienne est incomplète, on ne l'écrit pas.
  let extra;
  if (rows.length >= MAX_ITEMS) {
    const oldest = Object.keys(out).sort()[0];
    if (oldest) delete out[oldest];
    extra = { coupee: true };
  }
  return { out, ignored: bad.length, rows, bad, extra };
}

// Sommeil en listes parallèles (sleep_debut, sleep_fin, sleep_valeur : une ligne par morceau de nuit).
// Sans boucle dans le raccourci : instantané même avec les milliers de morceaux d'une appli comme Sleep Cycle.
function parallelRows(body, prefix) {
  const starts = lines(body[`${prefix}_debut`]);
  const ends = lines(body[`${prefix}_fin`]);
  const vals = lines(body[`${prefix}_valeur`]);
  const n = Math.min(starts.length, ends.length, MAX_ITEMS);
  const rows = [];
  for (let i = 0; i < n; i++) {
    if (!starts[i] && !ends[i]) continue;
    rows.push({ start: starts[i], end: ends[i], value: vals[i] || '', raw: `${starts[i]}|${ends[i]}|${vals[i] || ''}` });
  }
  return rows;
}

// Durée totale couverte par des intervalles qui peuvent se chevaucher.
function unionMs(spans) {
  const s = spans.slice().sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [cs, ce] = s[0];
  for (let i = 1; i < s.length; i++) {
    const [a, b] = s[i];
    if (a <= ce) { ce = Math.max(ce, b); } else { total += ce - cs; cs = a; ce = b; }
  }
  return total + (ce - cs);
}

// Pas en relevés bruts (montre + iPhone + apps) : on refait le dédoublonnage de Santé.
// Le raccourci envoie 4 listes parallèles (une ligne par relevé) : steps_debut, steps_fin,
// steps_valeur, steps_source. Chaque source est traitée à son tour, par priorité
// (Apple Watch, puis iPhone, puis les autres, la plus fournie d'abord) : un relevé ne compte
// que pour la part de son temps qu'aucune source plus prioritaire n'a déjà couverte.
const lines = (v) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/\r?\n/) : []).map((x) => x.trim());

function sourceRank(src) {
  const s = plain(src || '');
  if (/watch/.test(s)) return 0;
  if (/iphone/.test(s)) return 1;
  return 2;
}

// Temps (ms) de [a, b[ déjà couvert par des intervalles triés et fusionnés.
function coveredMs(cover, a, b) {
  let ms = 0;
  for (const [cs, ce] of cover) {
    if (cs >= b) break;
    if (ce > a) ms += Math.min(b, ce) - Math.max(a, cs);
  }
  return ms;
}
function mergeSpans(spans) {
  const s = spans.slice().sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

// `prefix` : « steps » (pas) ou « active » (énergie active, en kcal).
function dedupBySource(body, prefix, convert = (v) => v) {
  const starts = lines(body[`${prefix}_debut`]);
  const ends = lines(body[`${prefix}_fin`]);
  const vals = lines(body[`${prefix}_valeur`]);
  const srcs = lines(body[`${prefix}_source`]);
  const n = Math.min(starts.length, vals.length, MAX_ITEMS);
  const rows = [];
  const bad = [];
  const bySource = {};
  for (let i = 0; i < n; i++) {
    const raw = `${starts[i]}|${ends[i] || ''}|${vals[i]}|${srcs[i] || ''}`;
    rows.push({ raw });
    if (!starts[i] && !vals[i]) continue; // ligne vide
    const s = readDate(starts[i]);
    const e = readDate(ends[i]) || s;
    const n = toNumber(vals[i]);
    if (!s || n == null || n < 0) { bad.push(raw); continue; }
    const v = convert(n, vals[i]);
    const st = s.t;
    const en = e.t > st ? e.t : st + 60000; // dates à la minute : au moins une minute
    const src = srcs[i] || '?';
    (bySource[src] = bySource[src] || { rank: sourceRank(src), total: 0, items: [] }).items.push({ day: s.day, st, en, v });
    bySource[src].total += v;
  }
  const order = Object.entries(bySource).sort((a, b) => a[1].rank - b[1].rank || b[1].total - a[1].total);
  const out = {};
  let cover = [];
  for (const [, src] of order) {
    for (const it of src.items) {
      const dur = it.en - it.st;
      const free = Math.max(0, 1 - coveredMs(cover, it.st, it.en) / dur);
      out[it.day] = (out[it.day] || 0) + it.v * free;
    }
    cover = mergeSpans(cover.concat(src.items.map((it) => [it.st, it.en])));
  }
  const sources = Object.fromEntries(order.map(([name, s]) => [name.slice(0, 40), Math.round(s.total)]));
  const mismatch = starts.length !== vals.length || (ends.length && ends.length !== starts.length);
  return { out, ignored: bad.length, rows, bad, extra: { sources, ...(mismatch ? { listesInegales: [starts.length, ends.length, vals.length, srcs.length] } : {}) } };
}

// Poids : la dernière pesée de chaque jour.
function lastWeights(list) {
  const out = {};
  const at = {};
  const rows = readList(list);
  const bad = [];
  for (const r of rows) {
    const d = readDate(r.start) || readDate(r.end);
    const v = toNumber(r.value);
    if (!d || v == null) { bad.push(r.raw); continue; }
    if (at[d.day] == null || d.t >= at[d.day]) { at[d.day] = d.t; out[d.day] = kgOf(v, r.unit); }
  }
  return { out, ignored: bad.length, rows, bad };
}

const round = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;

// Corps reçu -> jours prêts à ranger. `today` = date du jour (AAAA-MM-JJ, UTC) pour la fenêtre.
export function computeDays(body, today) {
  const parts = {
    steps: body.steps_debut != null ? dedupBySource(body, 'steps') : dailySums(body.steps, (v) => v),
    kcal: dailySums(body.kcal, kcalOf),
    water: dailySums(body.water, litresOf),
    sleep_h: sleepHours(body.sleep_debut != null ? parallelRows(body, 'sleep') : body.sleep),
    weight: lastWeights(body.weight),
    protein: dailySums(body.protein, gramsOf),
    carbs: dailySums(body.carbs, gramsOf),
    fat: dailySums(body.fat, gramsOf),
    // Relevés bruts (montre + iPhone, dédoublonnés), sinon une liste déjà regroupée par jour.
    active_kcal: body.active_debut != null ? dedupBySource(body, 'active', kcalOf) : dailySums(body.active, kcalOf)
  };
  const digits = { steps: 0, kcal: 0, water: 2, sleep_h: 2, weight: 2, protein: 1, carbs: 1, fat: 1, active_kcal: 0 };
  const first = addDay(today, -DAYS_BACK);
  const firstActive = addDay(today, -ACTIVE_DAYS_BACK);
  const last = addDay(today, 1); // fuseaux en avance sur UTC
  const days = {};
  let ignored = 0;
  let outOfRange = 0;
  // Diagnostic renvoyé au raccourci : lignes reçues, un exemple, et la 1re ligne écartée.
  const diag = {};
  for (const [field, part] of Object.entries(parts)) {
    ignored += part.ignored;
    const d = { lignes: part.rows.length };
    if (part.rows.length) d.exemple = String(part.rows[0].raw).slice(0, 120);
    if (part.bad.length) d.ecartee = String(part.bad[0]).slice(0, 120);
    if (part.extra) Object.assign(d, part.extra);
    for (const [day, raw] of Object.entries(part.out)) {
      if (day < (field === 'active_kcal' ? firstActive : first) || day > last) { outOfRange++; continue; }
      const v = round(raw, digits[field]);
      // Santé renvoie 0 les jours sans saisie (eau, calories) : ce n'est pas une donnée, on n'écrase rien.
      if (v === 0 && ['water', 'kcal', 'protein', 'carbs', 'fat'].includes(field)) continue;
      const [min, max] = LIMITS[field];
      if (v < min || v > max) { ignored++; d.horsLimites = `${day} : ${v}`; continue; }
      (days[day] = days[day] || { day })[field] = v;
    }
    diag[field] = d;
  }
  // Noms des champs reçus : repère vite une faute de frappe dans le corps JSON du raccourci.
  diag.champs = Object.keys(body).slice(0, 20).map((k) => k.slice(0, 40));
  return { days: Object.values(days).sort((a, b) => (a.day < b.day ? -1 : 1)), ignored, outOfRange, diag };
}
// calcul:end

// ---------- Serveur ----------

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST attendu' }, 405);

  const key = (req.headers.get('x-oni-key') || '').trim();
  if (!/^oni_[0-9a-f]{48}$/.test(key)) return json({ error: 'clé Santé manquante ou invalide' }, 401);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'envoi trop gros' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch (e) { return json({ error: 'JSON invalide' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'JSON invalide' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false }
  });

  const { data: token, error: tokenError } = await sb.from('health_tokens')
    .select('user_id, last_used_at').eq('token_hash', await sha256Hex(key)).maybeSingle();
  if (tokenError) return json({ error: 'serveur indisponible' }, 500);
  if (!token) return json({ error: 'clé Santé inconnue : reconnecte Santé depuis l\'app' }, 401);
  if (token.last_used_at && Date.now() - Date.parse(token.last_used_at) < MIN_GAP_MS) {
    return json({ error: 'trop rapproché, réessaie dans quelques secondes' }, 429);
  }
  await sb.from('health_tokens').update({ last_used_at: new Date().toISOString() }).eq('user_id', token.user_id);

  const { days, ignored, outOfRange, diag } = computeDays(body, new Date().toISOString().slice(0, 10));
  // Journal de chaque envoi (Supabase > Edge Functions > sante > Logs) : lignes reçues par donnée,
  // un exemple et la 1re ligne écartée. Sert à comprendre une donnée qui ne remonte pas chez un athlète.
  console.log(`Envoi ${String(token.user_id).slice(0, 8)} : ${days.length} jours`, JSON.stringify(diag));
  if (!days.length) console.warn('Aucun jour rangé', JSON.stringify(diag));
  if (days.length) {
    const { error } = await sb.rpc('health_ingest', { p_user: token.user_id, p_days: days });
    if (error) {
      console.warn('Rangement impossible', error);
      return json({ error: 'enregistrement impossible' }, 500);
    }
  }
  return json({ ok: true, version: VERSION, days, ignored, outOfRange, diag });
});
