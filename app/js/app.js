// Point d'entrée : routes, rendu, actions.

import { addDays, addMonths, daysBetween, monthKey, parseMonth, parseYmd, today, weekKey, ymd } from './dates.js';
import {
  activeHabits, askPersistence, exportJson, getDay, getMonth, getState, getWeek, importJson, isOn,
  patchDay, patchDayByHand, patchMonth, patchWeek, patchWeekByHand, resetAll, subscribe, update
} from './store.js';
import { connectHealth, disconnectHealth, syncHealth } from './sante.js';
import { prepareStory, shareStory } from './bilan.js';
import { loadSocial } from './social.js';
import { sessionsOfWeek, plannedSessions } from './xp.js';
import { num, toast } from './ui.js';
import {
  accountFirstName, cloud, enablePush, initCloud, onCloudChange, pushPermission, signInGoogle, signOut, syncNow, testPush
} from './cloud.js';
import {
  accountView, athleteView, dayView, formeView, habitsView, tendancesView, handoffView, monthView, onboardingView, profileView, saisieView, socialView, targetsView, weekView
} from './views.js';

const root = document.getElementById('app');
const ui = { draftName: '', habitName: '', habitRhythm: 'day', busy: false, skipAccount: false, period: 7 };
let installPrompt = null;

// ---------- Routes ----------

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const name = parts[0] || 'jour';
  const arg = parts[1] || null;
  const todayKey = ymd(today());
  switch (name) {
    case 'saisie': case 'tendances': case 'forme': case 'bilan': return { name, day: validDay(arg) || todayKey };
    case 'semaine': return { name, week: arg && /^\d{4}-\d{2}-\d{2}$/.test(arg) ? weekKey(parseYmd(arg)) : weekKey(today()) };
    case 'mois': return { name, month: arg && /^\d{4}-\d{2}$/.test(arg) ? arg : monthKey(today()) };
    case 'communaute': case 'profil': case 'habitudes': case 'objectifs': case 'compte': return { name };
    case 'athlete': return /^[0-9a-f-]{36}$/i.test(arg || '') ? { name, id: arg } : { name: 'communaute' };
    default: return { name: 'jour', day: validDay(arg) || todayKey };
  }
}

function validDay(k) {
  if (!k || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return null;
  return k > ymd(today()) ? null : k;
}

const go = (hash) => { location.hash = hash; };

function timeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris'; } catch (e) { return 'Europe/Paris'; }
}

// ---------- Rendu ----------

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function render() {
  const r = route();
  const s = getState();
  const scrollY = window.scrollY;
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.input : null;
  let html;
  if (cloud.handoff === 'sent') {
    html = handoffView();
  } else if (r.name === 'compte') {
    html = accountView(ui);
  } else if (!s.profile) {
    html = onboardingView(ui);
  } else {
    switch (r.name) {
      case 'saisie': html = saisieView(r.day); break;
      case 'tendances': html = tendancesView(r.day); break;
      case 'forme': html = formeView(r.day); break;
      case 'bilan': html = dayView(r.day, ui); break; // l'accueil est le bilan (lien de la notification)
      case 'semaine': html = weekView(r.week); break;
      case 'mois': html = monthView(r.month); break;
      case 'communaute': html = socialView(ui); break;
      case 'athlete': html = athleteView(r.id); break;
      case 'profil': html = profileView({ canInstall: !!installPrompt, iosHint: isIos() && !isStandalone(), ios: isIos() }); break;
      case 'habitudes': html = habitsView(ui); break;
      case 'objectifs': html = targetsView(); break;
      default: html = dayView(r.day, ui);
    }
  }
  const sameScreen = root._lastRoute === location.hash;
  const before = sameScreen ? checkedBoxes() : null;
  root.innerHTML = html;
  if (before) bleed(before);
  root.dataset.route = s.profile ? r.name : 'onboarding';
  window.scrollTo(0, root._lastRoute === location.hash ? scrollY : 0);
  root._lastRoute = location.hash;
  // Image de la story préparée d'avance : sur iPhone, le partage doit partir dès le toucher.
  if ((r.name === 'jour' || r.name === 'bilan') && s.profile) prepareStory(r.day).catch(() => {});
  // Social : la liste se relit à l'ouverture (au plus une fois par minute).
  if ((r.name === 'communaute' || r.name === 'athlete') && s.profile) loadSocial().catch(() => {});
  if (focused) {
    const el = root.querySelector(`[data-input="${focused}"]`);
    if (el && el.dataset.live) { el.focus(); const v = el.value; el.setSelectionRange && el.setSelectionRange(v.length, v.length); }
  }
}

// Animation « sang » : une case qui vient d'être cochée sur le même écran
// se remplit. On repère les cases par leur action (ou lien) et leur rang.
function boxKeys() {
  const seen = {};
  return [...root.querySelectorAll('.box')].map((b) => {
    const host = b.closest('[data-act], a[href]');
    const id = host ? (host.dataset.act ? host.dataset.act + ':' + (host.dataset.arg || '') : host.getAttribute('href')) : '';
    seen[id] = (seen[id] || 0) + 1;
    return { b, key: id + '#' + seen[id] };
  });
}

function checkedBoxes() {
  return new Set(boxKeys().filter((x) => x.b.classList.contains('on')).map((x) => x.key));
}

function bleed(before) {
  let n = 0;
  for (const { b, key } of boxKeys()) {
    if (!b.classList.contains('on') || before.has(key)) continue;
    b.classList.add('fill');
    b.insertAdjacentHTML('beforeend', '<i class="drop" aria-hidden="true"></i>');
    n++;
  }
  if (n && navigator.vibrate) navigator.vibrate(12);
}

// Si on touche un bouton juste après avoir rempli un champ, la sauvegarde du champ
// ne doit pas redessiner l'écran sous le doigt (le tap serait perdu) : on attend le relâchement.
let pointerDown = false;
let pendingRender = false;
function scheduleRender() {
  if (pointerDown) { pendingRender = true; return; }
  render();
}
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, () => {
  pointerDown = false;
  if (pendingRender) { pendingRender = false; setTimeout(render, 0); }
}, true));

subscribe(scheduleRender);
// ---------- Transitions entre les pages ----------
// Onglets du bas : glissement selon leur ordre. Pages de détail (saisie, forme…) :
// elles arrivent par la droite et repartent par la gauche. Même page à une autre date :
// glissement vers le passé ou le futur.
const TABS = ['jour', 'semaine', 'mois', 'communaute', 'profil'];
const DETAIL = { saisie: 'jour', forme: 'jour', tendances: 'jour', bilan: 'jour', athlete: 'communaute', habitudes: 'profil', objectifs: 'profil', compte: 'profil' };
let shownRoute = route();
let currentSlide = null;

function slideDirection(from, to) {
  if (from.name === to.name) {
    const k1 = from.day || from.week || from.month || '';
    const k2 = to.day || to.week || to.month || '';
    return k1 === k2 ? null : k2 > k1 ? 'fwd' : 'back';
  }
  if (DETAIL[to.name] && !DETAIL[from.name]) return 'fwd';
  if (DETAIL[from.name] && !DETAIL[to.name]) return 'back';
  const i1 = TABS.indexOf(DETAIL[from.name] || from.name);
  const i2 = TABS.indexOf(DETAIL[to.name] || to.name);
  return i2 >= i1 ? 'fwd' : 'back';
}

function onRouteChange() {
  const next = route();
  const dirn = slideDirection(shownRoute, next);
  shownRoute = next;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!dirn || calm || !document.startViewTransition || !getState().profile) { render(); return; }
  document.documentElement.dataset.slide = dirn;
  const t = document.startViewTransition(() => render());
  currentSlide = t;
  t.ready.catch(() => {}); // une page changée très vite annule l'animation précédente : normal
  t.finished.catch(() => {}).then(() => { if (currentSlide === t) delete document.documentElement.dataset.slide; });
}

window.addEventListener('hashchange', onRouteChange);

// ---------- Actions (boutons) ----------

function currentDay() {
  const r = route();
  return r.day || ymd(today());
}

function toggleHabit(id) {
  const r = route();
  if (r.name === 'semaine') {
    const w = getWeek(r.week);
    patchWeek(r.week, { habits: { ...w.habits, [id]: !w.habits[id] } });
  } else if (r.name === 'mois') {
    const m = getMonth(r.month);
    patchMonth(r.month, { habits: { ...m.habits, [id]: !m.habits[id] } });
  } else {
    const k = currentDay();
    const d = getDay(k);
    patchDay(k, { habits: { ...d.habits, [id]: !d.habits[id] } });
  }
}

function download(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const actions = {
  start() {
    const name = (ui.draftName || accountFirstName()).trim();
    if (!name) { toast('Indique ton prénom'); return; }
    update((s) => { s.profile = { name }; });
    askPersistence();
    go('#/jour');
  },
  'day-prev'() {
    const k = currentDay();
    if (daysBetween(parseYmd(k), today()) >= 7) return;
    go(`#/jour/${ymd(addDays(parseYmd(k), -1))}`);
  },
  'day-next'() {
    const next = ymd(addDays(parseYmd(currentDay()), 1));
    go(next >= ymd(today()) ? '#/jour' : `#/jour/${next}`);
  },
  'bilan-prev'() {
    const k = currentDay();
    if (daysBetween(parseYmd(k), today()) >= 30) return;
    go(`#/bilan/${ymd(addDays(parseYmd(k), -1))}`);
  },
  'bilan-next'() {
    const next = ymd(addDays(parseYmd(currentDay()), 1));
    if (next > ymd(today())) return;
    go(`#/bilan/${next}`);
  },
  async 'bilan-share'() {
    try {
      const res = await shareStory(currentDay());
      if (res === 'downloaded') toast('Image enregistrée');
      if (res === 'retry') toast('Image prête, touche encore Partager');
    } catch (e) {
      console.warn('Partage', e);
      toast('Partage impossible, réessaie');
    }
  },
  'toggle-mobility'() { const k = currentDay(); patchDay(k, { mobility: !getDay(k).mobility }); },
  session(arg) { const k = currentDay(); patchDay(k, { session: getDay(k).session === arg ? null : arg }); },
  'water-add'(arg) {
    const k = currentDay();
    const next = Math.max(0, Math.round((getDay(k).water + parseFloat(arg)) * 100) / 100);
    patchDayByHand(k, { water: next });
  },
  'steps-add'(arg) { const k = currentDay(); patchDayByHand(k, { steps: (getDay(k).steps || 0) + Number(arg) }); },
  'sleep-band'(arg) { const k = currentDay(); const v = Number(arg); patchDayByHand(k, { sleep: getDay(k).sleep === v ? null : v }); },
  routine(id) { update((s) => { s.routines = { ...(s.routines || {}), [id]: !isOn(id) }; }); },
  fatigue(arg) { patchDay(currentDay(), { fatigue: Number(arg) }); },
  pain(arg) { patchDay(currentDay(), arg === 'yes' ? { pain: true } : { pain: false, painZone: null }); },
  zone(arg) { const k = currentDay(); patchDay(k, { painZone: getDay(k).painZone === arg ? null : arg }); },
  'toggle-habit': toggleHabit,

  'week-prev'() { go(`#/semaine/${ymd(addDays(parseYmd(route().week), -7))}`); },
  'week-next'() {
    const next = ymd(addDays(parseYmd(route().week), 7));
    go(next > weekKey(today()) ? '#/semaine' : `#/semaine/${next}`);
  },
  planned(arg) { patchWeek(route().week, { sessions: Number(arg) }); },
  'session-day'(k) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || k > ymd(today())) return;
    patchDay(k, { session: getDay(k).session === 'done' ? null : 'done' });
  },
  'toggle-video'() { const wk = route().week; patchWeek(wk, { video: !getWeek(wk).video }); },
  'toggle-rehab'() { const wk = route().week; patchWeek(wk, { rehab: !getWeek(wk).rehab }); },
  'toggle-review'() { const wk = route().week; patchWeek(wk, { sentAt: getWeek(wk).sentAt ? null : new Date().toISOString() }); },

  'month-prev'() { go(`#/mois/${monthKey(addMonths(parseMonth(route().month), -1))}`); },
  'month-next'() {
    const next = monthKey(addMonths(parseMonth(route().month), 1));
    go(next >= monthKey(today()) ? '#/mois' : `#/mois/${next}`);
  },
  'toggle-paid'() {
    const mk = route().month;
    const paid = !getMonth(mk).coachPaid;
    patchMonth(mk, { coachPaid: paid, paidAt: paid ? new Date().toISOString() : null });
  },

  'habit-rhythm'(arg) { ui.habitRhythm = arg; render(); },
  'habit-add'() {
    const name = ui.habitName.trim();
    if (!name) { toast('Donne un nom à ton habitude'); return; }
    const id = `h${Date.now().toString(36)}`;
    update((s) => { s.habits.push({ id, name, rhythm: ui.habitRhythm, createdAt: ymd(today()), archivedAt: null }); });
    ui.habitName = '';
    render();
    toast('Habitude ajoutée');
  },
  'habit-remove'(id) {
    const h = getState().habits.find((x) => x.id === id);
    if (!h || !window.confirm(`Supprimer « ${h.name} » ? L'XP déjà gagnée est gardée.`)) return;
    update((s) => {
      const target = s.habits.find((x) => x.id === id);
      if (target.createdAt === ymd(today())) s.habits = s.habits.filter((x) => x.id !== id);
      else target.archivedAt = ymd(today());
    });
  },

  async 'login-google'() {
    try { await signInGoogle(); } catch (e) { toast('Connexion Google impossible'); }
  },
  'skip-account'() { ui.skipAccount = true; render(); },
  period(arg) { ui.period = Number(arg); render(); },
  'social-tab'(arg) { ui.socialTab = arg === 'semaine' ? 'semaine' : 'niveau'; render(); },
  'social-refresh'() { loadSocial(true).catch(() => {}); },

  async 'reminder-toggle'() {
    const r = getState().reminder;
    if (r.on && pushPermission() === 'granted') {
      update((s) => { s.reminder = { ...s.reminder, on: false }; });
      toast('Rappel coupé');
      return;
    }
    try {
      await enablePush();
      update((s) => { s.reminder = { ...s.reminder, on: true }; s.tz = timeZone(); });
      toast(`Rappel activé à ${getState().reminder.time.replace(':', ' h ')}`);
    } catch (e) {
      console.warn('Rappel non activé', e);
      toast(pushPermission() === 'denied' ? 'Notifications refusées' : 'Activation impossible, réessaie');
      render();
    }
  },
  async 'reminder-test'() {
    try {
      const n = await testPush();
      toast(n ? 'Notification envoyée' : 'Aucun téléphone inscrit, réactive le rappel');
    } catch (e) {
      console.warn('Test impossible', e);
      toast('Envoi impossible, réessaie');
    }
  },
  'sync-now'() { syncNow(); },

  'health-setup'() { update((s) => { s.healthSetupOk = !s.healthSetupOk; }); },
  async 'health-connect'() {
    if (!getState().healthSetupOk) { toast('Fais d’abord l’étape 0'); return; }
    try { await connectHealth(); } catch (e) { console.warn('Santé', e); toast('Connexion à Santé impossible, réessaie'); }
  },
  async 'health-sync'() {
    try { await syncHealth(); } catch (e) { console.warn('Santé', e); toast('Synchro Santé impossible, réessaie'); }
  },
  async 'health-disconnect'() {
    if (!window.confirm('Déconnecter l\'app Santé ? Le raccourci ne pourra plus rien envoyer. Les chiffres déjà reçus restent.')) return;
    try { await disconnectHealth(); toast('App Santé déconnectée'); } catch (e) { toast('Déconnexion impossible, réessaie'); }
  },
  async logout() {
    if (!window.confirm('Te déconnecter ? Tes données restent sur ce téléphone.')) return;
    await signOut();
    toast('Déconnecté');
  },

  async install() {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    render();
  },
  export() { download(`oni-habits-${ymd(today())}.json`, exportJson()); },
  import() { document.getElementById('import-file').click(); },
  reset() {
    if (!window.confirm('Tout effacer sur ce téléphone ? Tes journées, semaines et habitudes seront perdues. Exporte d’abord si tu veux les garder.')) return;
    resetAll();
    go('#/jour');
  }
};

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el.dataset.arg);
});

// ---------- Champs ----------

function setTarget(field, raw) {
  const v = num(raw);
  if (v == null || v <= 0) return;
  update((s) => {
    const t = s.targets;
    if (field === 'steps') t.steps = Math.round(v);
    if (field === 'water') t.water = Math.round(v * 100) / 100;
    if (field === 'kcalMin') t.kcalMin = Math.round(v);
    if (field === 'kcalMax') t.kcalMax = Math.round(v);
    if (t.kcalMin > t.kcalMax) [t.kcalMin, t.kcalMax] = [t.kcalMax, t.kcalMin];
  });
}

// Macros en grammes (une décimale). Champ vidé = plus de valeur.
function setMacro(field, raw) {
  const n = num(raw);
  patchDayByHand(currentDay(), { [field]: n == null ? null : Math.max(0, Math.round(n * 10) / 10) });
}
function setMacroTarget(field, raw) {
  const n = num(raw);
  update((s) => { s.targets[field] = n == null || n <= 0 ? null : Math.round(n); });
}

const inputs = {
  'draft-name'(v) { ui.draftName = v; },
  'habit-name'(v) { ui.habitName = v; },
  steps(v) { const n = num(v); patchDayByHand(currentDay(), { steps: n == null ? null : Math.max(0, Math.round(n)) }); },
  kcal(v) { const n = num(v); patchDayByHand(currentDay(), { kcal: n == null ? null : Math.max(0, Math.round(n)) }); },
  activeKcal(v) { const n = num(v); patchDayByHand(currentDay(), { activeKcal: n == null ? null : Math.max(0, Math.round(n)) }); },
  protein(v) { setMacro('protein', v); },
  carbs(v) { setMacro('carbs', v); },
  fat(v) { setMacro('fat', v); },
  't-protein'(v) { setMacroTarget('protein', v); },
  't-carbs'(v) { setMacroTarget('carbs', v); },
  't-fat'(v) { setMacroTarget('fat', v); },
  weight(v) { const n = num(v); patchWeekByHand(route().week, { weight: n == null || n <= 0 ? null : Math.round(n * 10) / 10 }); },
  't-steps'(v) { setTarget('steps', v); },
  't-water'(v) { setTarget('water', v); },
  't-kcalMin'(v) { setTarget('kcalMin', v); },
  't-kcalMax'(v) { setTarget('kcalMax', v); },
  'p-name'(v) { if (v.trim()) update((s) => { s.profile = { ...(s.profile || {}), name: v.trim() }; }); },
  'reminder-time'(v) { update((s) => { s.reminder = { ...s.reminder, time: v }; s.tz = timeZone(); }); },
  'program-start'(v) {
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
    update((s) => { s.programStart = v || null; });
  },
  'coach-name'(v) { update((s) => { s.coachName = v.trim() || 'Pierre'; }); }
};

// Saisie au fil de l'eau pour les champs « live » (pas de re-rendu), validation à la sortie du champ pour les autres.
root.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.input && ['draft-name', 'habit-name'].includes(el.dataset.input)) {
    inputs[el.dataset.input](el.value);
  }
});

root.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'import-file' && el.files && el.files[0]) {
    el.files[0].text().then((txt) => {
      if (!window.confirm('Remplacer les données de ce téléphone par cette sauvegarde ?')) return;
      try { importJson(txt); toast('Sauvegarde importée'); } catch (err) { toast('Fichier non reconnu'); }
    });
    return;
  }
  const key = el.dataset && el.dataset.input;
  if (!key || ['draft-name', 'habit-name'].includes(key)) return;
  if (inputs[key]) inputs[key](el.value);
});

// Les segments de l'accueil et des objectifs (séances par semaine).
actions['t-sessions'] = (arg) => update((s) => { s.targets.sessions = Number(arg); });

// Valider un champ avec la touche Entrée referme le clavier.
root.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur();
});

// ---------- Installation ----------

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (route().name === 'profil') render();
});

// En local, pas de service worker (sinon on teste une vieille version en cache), sauf avec ?sw.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('sw');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !isLocal) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      // Une app installée reste ouverte en arrière-plan : on regarde s'il y a du neuf
      // à chaque retour dessus, et toutes les 30 minutes.
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      setInterval(check, 30 * 60 * 1000);
    } catch (err) {
      console.warn('Service worker non enregistré', err);
    }
  });
  // La nouvelle version a pris la main : on propose de recharger (pas au tout premier lancement).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBar(); });
}

function showUpdateBar() {
  if (document.getElementById('update-bar')) return;
  const bar = document.createElement('button');
  bar.type = 'button';
  bar.id = 'update-bar';
  bar.className = 'update-bar';
  bar.innerHTML = '<span>Nouvelle version disponible</span><b>Mettre à jour</b>';
  bar.addEventListener('click', () => location.reload());
  document.body.appendChild(bar);
}
// Au retour sur l'app après minuit, on repasse sur la bonne journée.
let lastDay = ymd(today());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ymd(today()) !== lastDay) {
    lastDay = ymd(today());
    render();
  }
});

render();
onCloudChange(scheduleRender);
initCloud();

// Pour déboguer dans la console.
window.oni = { getState, plannedSessions, cloud };
