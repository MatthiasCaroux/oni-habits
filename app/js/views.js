// Les écrans de l'app. Chaque fonction renvoie le HTML de l'écran.

import {
  addDays, addMonths, daysBetween, fmtDayMonth, fmtLong, fmtMonth, fmtShort, isoWeek, lastDayOfMonth,
  monthKey, monthName, mondayOf, parseMonth, parseYmd, today, weekKey, weekRangeLabel, ymd
} from './dates.js';
import { ROUTINES, activeHabits, getDay, getMonth, getState, getWeek, isOn } from './store.js';
import { SLEEP_BANDS, XP, dayMax, dayScore, habitActiveOn, levelOf, sessionsOfWeek, sleepBand, streaks, totalXp, weekKeyOfToday, weekMax, weekScore } from './xp.js';
import { allTrends, hero, stepsChart, summaryTiles } from './stats.js';
import { bilanLink, lockInCard } from './bilan.js';
import { findAthlete, ranking, safeCard, social, todayScore } from './social.js';
import { checkRow, esc, fr, frDec, icon, logo, nav, segmented, segs } from './ui.js';
import { accountFirstName, cloud, pushPermission } from './cloud.js';
import { HEALTH_SHORTCUT_URL } from './config.js';
import { health, healthConnectedHere } from './sante.js';

const GOOGLE_G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

function syncLabel() {
  const t = cloud.lastSync;
  const hm = t ? `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
  switch (cloud.status) {
    case 'syncing': return 'Synchronisation…';
    case 'ok': return `Sauvegardé à ${hm}`;
    case 'offline': return 'Hors ligne : envoi au retour du réseau';
    case 'error': return 'Erreur de synchro, réessaie plus tard';
    default: return '';
  }
}

// Bloc « Compte » du profil.
function accountBlock() {
  if (!cloud.enabled) return '';
  if (cloud.user) {
    return `<section class="card account">
      <div class="sec-h"><h2>Mon compte</h2><span class="tag${cloud.status === 'ok' ? ' ok' : cloud.status === 'error' ? ' warn' : ''}">${esc(syncLabel())}</span></div>
      <p class="acc-mail">${esc(cloud.user.email || '')}</p>
      <div class="grid2">
        <button type="button" class="btn ghost" data-act="sync-now">Synchroniser</button>
        <button type="button" class="btn ghost" data-act="logout">Se déconnecter</button>
      </div>
    </section>`;
  }
  return `<section class="card account">
      <div class="sec-h"><h2>Sauvegarde en ligne</h2></div>
      <p class="hint">Connecte-toi pour retrouver tes données sur n'importe quel téléphone.</p>
      <button type="button" class="btn google" data-act="login-google">${GOOGLE_G} Continuer avec Google</button>
    </section>`;
}

// Badge « Santé » à côté d'un chiffre venu de l'app Santé.
const fromHealth = (src, field) => (src && src[field] === 'sante' ? '<span class="tag src">Santé</span>' : '');

function sinceLabel(d) {
  if (!d) return 'Rien reçu pour l\'instant';
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 2) return 'Reçu à l\'instant';
  if (min < 60) return `Reçu il y a ${min} min`;
  const hm = `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
  if (ymd(d) === ymd(today())) return `Reçu aujourd'hui à ${hm}`;
  return `Reçu le ${d.getDate()}/${d.getMonth() + 1} à ${hm}`;
}

// Mini-guide des automatisations : iOS ne laisse aucune app les créer, l'athlète le fait une fois.
function autoGuide() {
  const step = (title, trigger) => `<li><b>${title}</b> : onglet <b>Automatisation</b> → <b>+</b> → ${trigger} → <b>Exécuter immédiatement</b>, désactive <b>M'avertir lors de l'exécution</b> → <b>Suivant</b> → choisis <b>ONI Santé</b>.</li>`;
  return `<details class="autoguide">
      <summary>Synchro automatique · 2 min, une seule fois</summary>
      <p class="hint">Sans rien toucher, tes données arrivent quand tu branches ton téléphone et quand tu arrêtes ton réveil. Aucune notification.</p>
      <ol>
        ${step('Chargeur', '<b>Chargeur</b> → <b>Est connecté</b>')}
        ${step('Réveil', '<b>Alarme</b> → <b>Est arrêtée</b> → <b>Toute alarme</b>')}
      </ol>
      <p class="hint">Pas de réveil ? La première suffit.</p>
      <a class="btn ghost" href="shortcuts://">Ouvrir Raccourcis</a>
    </details>`;
}

// Étape 0 : deux réglages iPhone que l'app ne peut pas faire à la place de l'athlète
// (iOS ne laisse pas une app web ouvrir un écran précis des Réglages).
function iosSetup(reminder) {
  const ok = !!getState().healthSetupOk;
  return `<div class="iossetup${ok && !reminder ? ' done' : ''}">
      <span class="lab">0. Réglages iPhone · une seule fois</span>
      <ol>
        <li><b>Réglages → Apps → Raccourcis → Avancé</b> → active <b>Autoriser le partage de grandes quantités de données</b>. Sans ça, iOS bloque l'envoi des pas.</li>
        <li><b>Réglages → ton nom → iCloud → iCloud Drive</b> activé : ta clé ONI y est rangée.</li>
      </ol>
      ${reminder ? '' : checkRow({ act: 'health-setup', checked: ok, label: 'C’est fait, les deux sont activés' })}
    </div>`;
}

// Bloc « App Santé » du profil (iPhone, via le raccourci ONI Santé).
function healthBlock(env) {
  if (!cloud.enabled || !cloud.user || health.status === 'unavailable') return '';
  let body;
  if (!env.ios) {
    body = '<p class="hint">Sur iPhone, tes pas, ton sommeil, ton poids, tes calories et ton eau peuvent se remplir tout seuls depuis l\'app Santé.</p>';
  } else if (health.status === 'on' && healthConnectedHere()) {
    const stale = !health.lastAt || Date.now() - health.lastAt.getTime() > 26 * 3600000;
    body = `<p class="hint ${stale ? 'warn' : 'ok'}">${esc(sinceLabel(health.lastAt))}</p>
      ${stale ? '<p class="hint">Rien reçu depuis plus d’un jour : appuie sur Synchroniser et vérifie tes automatisations. Si le raccourci parle de données « non autorisées », c’est le réglage iPhone ci-dessous.</p>' : ''}
      ${stale ? iosSetup(true) : ''}
      <div class="grid2">
        <button type="button" class="btn ghost" data-act="health-sync">Synchroniser</button>
        <button type="button" class="btn ghost" data-act="health-disconnect">Déconnecter</button>
      </div>
      ${autoGuide()}`;
  } else {
    const install = HEALTH_SHORTCUT_URL
      ? `<a class="btn ghost" href="${esc(HEALTH_SHORTCUT_URL)}">1. Installer le raccourci ONI Santé</a>`
      : '<p class="hint">1. Installe le raccourci « ONI Santé » (lien bientôt disponible).</p>';
    const ready = !!getState().healthSetupOk;
    body = `<p class="hint">Tes pas, ton sommeil, ton poids, tes calories, tes macros et ton eau se remplissent tout seuls depuis l'app Santé.</p>
      ${iosSetup(false)}
      ${install}
      <button type="button" class="btn" data-act="health-connect"${ready ? '' : ' disabled'}>2. Connecter l'app Santé</button>
      ${ready ? '' : '<p class="hint warn">Fais d’abord l’étape 0 et coche « C’est fait ».</p>'}
      ${health.status === 'on' ? '<p class="hint">Santé est déjà connecté sur un autre téléphone : le connecter ici coupera l\'autre.</p>' : ''}`;
  }
  return `<section class="card account">
      <div class="sec-h"><h2>App Santé</h2>${health.status === 'on' && healthConnectedHere() && env.ios ? '<span class="tag ok">Connectée</span>' : ''}</div>
      ${body}
    </section>`;
}

// Bloc « Rappel du soir » du profil.
const REMINDER_TIMES = ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00', '22:30'];

function reminderBlock(env) {
  if (!cloud.enabled) return '';
  const r = getState().reminder;
  const perm = pushPermission();
  let body;
  if (!cloud.user) {
    body = '<p class="hint">Connecte-toi avec Google pour recevoir les rappels.</p>';
  } else if (env.iosHint) {
    body = '<p class="hint">Sur iPhone, installe d\'abord l\'app sur l\'écran d\'accueil (Partager puis « Sur l’écran d’accueil »), puis active le rappel depuis l\'app installée.</p>';
  } else if (perm === 'unsupported') {
    body = '<p class="hint">Ce navigateur ne gère pas les notifications.</p>';
  } else if (perm === 'denied') {
    body = '<p class="hint">Les notifications sont bloquées pour ONI Habits. Autorise-les dans les réglages du téléphone, puis reviens ici.</p>';
  } else {
    const on = r.on && perm === 'granted';
    body = `<button type="button" class="item toggle" role="switch" aria-checked="${on}" data-act="reminder-toggle">
        <span class="lbl"><span class="t">Me rappeler si ma journée n'est pas complète</span></span>
        <span></span>
        <span class="switch${on ? ' on' : ''}" aria-hidden="true"><i></i></span>
      </button>
      ${on ? `<div class="reminder-row">
        <label class="lab" for="reminder-time">À</label>
        <select id="reminder-time" class="input" data-input="reminder-time">
          ${REMINDER_TIMES.map((t) => `<option value="${t}"${t === r.time ? ' selected' : ''}>${t.replace(':', ' h ')}</option>`).join('')}
        </select>
        <button type="button" class="btn ghost" data-act="reminder-test">Tester</button>
      </div>` : ''}`;
  }
  return `<section class="card account">
      <div class="sec-h"><h2>Rappel du soir</h2></div>
      ${body}
    </section>`;
}

// ---------- Connexion ----------

export function accountView(ui) {
  const back = getState().profile ? '#/profil' : '#/jour';
  if (!cloud.enabled) {
    return `${pageHead({ back, kicker: 'Compte', title: 'Connexion' })}
      <main class="main"><p class="hint center">La sauvegarde en ligne n'est pas encore activée.</p></main>`;
  }
  if (cloud.user) {
    return `${pageHead({ back, kicker: 'Compte', title: 'Connecté' })}
      <main class="main"><p class="hint center">${esc(cloud.user.email || '')}</p><a class="btn" href="#/jour">Continuer</a></main>`;
  }
  return `${pageHead({ back, kicker: 'Compte', title: 'Connexion' })}
    <main class="main">${loginBlock(ui)}</main>`;
}

// Connexion Google uniquement. Le compte est créé à la première connexion :
// « s'inscrire » et « se connecter » sont le même geste.
function loginBlock(ui) {
  return `<button type="button" class="btn google" data-act="login-google"${ui.busy ? ' disabled' : ''}>${GOOGLE_G} Continuer avec Google</button>
    ${cloud.authError ? `<p class="hint center">La connexion n'a pas abouti, réessaie.</p>` : ''}`;
}

// Page Google ouverte dans Safari depuis l'app installée (iPhone) : la connexion est
// transmise à l'app, il suffit d'y revenir.
export function handoffView() {
  return `<main class="main onboarding">
    <div class="ob-logo">${logo(64)}<span class="ob-sub">HABITS</span></div>
    <p class="lead">Connexion réussie.</p>
    <p class="hint center ok">Ferme cette page et reviens dans l'app ONI Habits : ton compte s'y connecte tout seul.</p>
  </main>`;
}

export const MACROS = [
  { id: 'protein', label: 'Protéines' },
  { id: 'carbs', label: 'Glucides' },
  { id: 'fat', label: 'Lipides' }
];

const ZONES = ['Épaule', 'Coude', 'Poignet', 'Dos', 'Hanche', 'Genou', 'Cheville'];

// Les 4 tranches de sommeil, en boutons.
function sleepButtons(d) {
  const cur = sleepBand(d.sleep);
  return SLEEP_BANDS.map((b, i) =>
    `<button type="button" class="${cur === i ? 'on' : ''}" aria-pressed="${cur === i}" data-act="sleep-band" data-arg="${b.v}">${b.label}</button>`).join('');
}

function linkItem({ href, checked, partial = false, label, sub = '', xp = '', extra = '' }) {
  return `<a class="item" href="${href}">
    <span class="box${checked ? ' on' : partial ? ' part' : ''}">${checked ? icon.check() : ''}</span>
    <span class="lbl"><span class="t">${esc(label)}</span>${extra}</span>
    <span class="xp${checked || partial ? ' on' : ''}">${esc(xp)}</span>
  </a>`;
}

function actItem({ href, checked, partial = false, label, extra = '', action, xp, on }) {
  const lbl = href
    ? `<a class="lbl" href="${href}"><span class="t">${esc(label)}</span>${extra}</a>`
    : `<span class="lbl"><span class="t">${esc(label)}</span>${extra}</span>`;
  return `<div class="item act">
    <span class="box${checked ? ' on' : partial ? ' part' : ''}">${checked ? icon.check() : ''}</span>
    ${lbl}
    <span class="xp${on ? ' on' : ''}">${esc(xp)}</span>
    ${action}
  </div>`;
}

function pageHead({ back, kicker, title, right = '' }) {
  return `<header class="top">
    ${back ? `<a class="iconbtn" href="${back}" aria-label="Retour">${icon.back()}</a>` : ''}
    <div class="head-txt"><div class="kicker">${kicker}</div><h1 class="title">${title}</h1></div>
    ${right}
  </header>`;
}

function xpPlus(v) { return v > 0 ? `+${v}` : '0'; }

// ---------- Accueil (premier lancement) ----------

export function onboardingView(ui) {
  const t = getState().targets;
  const head = `<div class="ob-logo">${logo(64)}<span class="ob-sub">HABITS</span></div>`;

  // Étape 1 : le compte (création ou connexion, c'est le même bouton).
  if (cloud.enabled && !cloud.user && !ui.skipAccount) {
    if (!cloud.ready) return `<main class="main onboarding">${head}<p class="hint center">Chargement…</p></main>`;
    return `<main class="main onboarding">
      ${head}
      <p class="lead">Ta routine ONI, jour après jour. Crée ton compte pour retrouver tes données sur n'importe quel téléphone.</p>
      <span class="lab center">Créer mon compte ou me connecter</span>
      ${loginBlock(ui)}
      <button type="button" class="linkbtn" data-act="skip-account">Continuer sans compte</button>
    </main>`;
  }
  // Connecté : on récupère d'abord ce qui est déjà sur le compte.
  if (cloud.user && cloud.status === 'syncing') {
    return `<main class="main onboarding">${head}<p class="hint center">Récupération de tes données…</p></main>`;
  }

  // Étape 2 : prénom et objectifs.
  const name = ui.draftName || accountFirstName();
  return `<main class="main onboarding">
    ${head}
    ${cloud.user ? `<p class="hint center ok">Compte créé · ${esc(cloud.user.email || '')}</p>` : ''}
    <section class="card form">
      <label class="lab" for="ob-name">Ton prénom</label>
      <input id="ob-name" class="input" data-input="draft-name" value="${esc(name)}" autocomplete="given-name" placeholder="Prénom">
      <p class="hint">Tes objectifs, ceux que Pierre t'a donnés. Tu pourras les changer plus tard.</p>
      ${targetFields(t)}
    </section>
    <button type="button" class="btn" data-act="start">C'est parti</button>
  </main>`;
}

function targetFields(t) {
  const fields = [];
  if (isOn('steps')) fields.push(`<div><label class="lab" for="t-steps">Pas par jour</label><input id="t-steps" class="input" inputmode="numeric" data-input="t-steps" value="${t.steps}"></div>`);
  if (isOn('water')) fields.push(`<div><label class="lab" for="t-water">Eau (L)</label><input id="t-water" class="input" inputmode="decimal" data-input="t-water" value="${frDec(t.water, 2)}"></div>`);
  if (isOn('kcal')) {
    fields.push(`<div><label class="lab" for="t-kmin">Calories min.</label><input id="t-kmin" class="input" inputmode="numeric" data-input="t-kcalMin" value="${t.kcalMin}"></div>`);
    fields.push(`<div><label class="lab" for="t-kmax">Calories max.</label><input id="t-kmax" class="input" inputmode="numeric" data-input="t-kcalMax" value="${t.kcalMax}"></div>`);
  }
  const macros = isOn('macros') ? `<span class="lab">Macros par jour (g) <span class="muted">· vide = pas de cible</span></span>
    <div class="grid3">${MACROS.map((m) => `<div><label class="lab" for="t-${m.id}">${m.label}</label><input id="t-${m.id}" class="input" inputmode="numeric" data-input="t-${m.id}" value="${t[m.id] ?? ''}" placeholder="—"></div>`).join('')}</div>` : '';
  return `${fields.length ? `<div class="grid2">${fields.join('')}</div>` : ''}
    ${macros}
    ${isOn('session') ? `<span class="lab">Séances par semaine</span>
    ${segmented('Séances par semaine', [1, 2, 3, 4, 5, 6, 7], t.sessions, 't-sessions')}` : ''}`;
}

// ---------- Jour ----------

// Pastille de niveau : un petit anneau qui se remplit vers le niveau suivant.
function levelBadge(lv) {
  const c = 2 * Math.PI * 15;
  return `<a class="lvl" href="#/profil" aria-label="Niveau ${lv.level}, voir mon profil">
    <svg viewBox="0 0 38 38" aria-hidden="true"><circle cx="19" cy="19" r="15" class="trk"/>
      <circle cx="19" cy="19" r="15" class="arc" stroke-dasharray="${(lv.pct * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 19 19)"/></svg>
    <b>${lv.level}</b>
  </a>`;
}

const PERIODS = [7, 14, 30];

export function dayView(key, ui = {}) {
  const s = getState();
  const date = parseYmd(key);
  const isToday = key === ymd(today());
  const sc = dayScore(key);
  const d = sc.day;
  const st = streaks();
  const lv = levelOf(totalXp());
  const title = isToday ? 'Aujourd’hui' : daysBetween(date, today()) === 1 ? 'Hier' : fmtShort(date);
  const canPrev = daysBetween(date, today()) < 7;
  const period = PERIODS.includes(ui.period) ? ui.period : 7;

  const formeSub = d.fatigue == null ? 'Fatigue, douleur'
    : d.pain ? `Douleur signalée${d.painZone ? ' · ' + d.painZone : ''}` : 'Aucune douleur signalée';
  const formeLabel = d.fatigue == null ? 'Forme' : `Forme · fatigue ${d.fatigue}/5`;
  const xpOf = (k) => (sc.checks[k] ? `+${XP[k]}` : XP[k]);

  const wKey = weekKey(date);
  const ws = weekScore(wKey);
  const boxes = [];
  for (let i = 0; i < ws.planned; i++) boxes.push(`<i class="${i < ws.done ? 'on' : ''}">${i < ws.done ? icon.check(12) : ''}</i>`);

  const habits = s.habits.filter((h) => h.rhythm === 'day' && habitActiveOn(h, key));
  const quick = [
    isOn('steps') ? '<button type="button" class="qpill" data-act="steps-add" data-arg="1000">+1 000 pas</button>' : '',
    isOn('water') ? '<button type="button" class="qpill" data-act="water-add" data-arg="0.25">+0,25 L</button>' : '',
    `<a class="qpill red" href="#/saisie/${key}">Saisir</a>`
  ].join('');

  return `<header class="top">
      ${logo()}
      <span class="hdr-r">
        ${levelBadge(lv)}
        <span class="pill streak">${icon.flame()} ${st.current} j</span>
      </span>
    </header>
    <main class="main">
      <div class="dayhead">
        <button type="button" class="iconbtn" data-act="day-prev" aria-label="Jour précédent"${canPrev ? '' : ' disabled'}>${icon.prev()}</button>
        <div class="head-txt"><div class="kicker">${esc(fmtLong(date))}</div><h1 class="title">${esc(title)}</h1></div>
        <button type="button" class="iconbtn" data-act="day-next" aria-label="Jour suivant"${isToday ? ' disabled' : ''}>${icon.next()}</button>
      </div>

      ${hero(key)}
      <div class="quick-row">${quick}</div>
      ${bilanLink(key)}

      <div class="sec-h"><h2>Ma journée</h2></div>
      <div class="list noxp">
        ${isOn('mobility') ? checkRow({ act: 'toggle-mobility', checked: d.mobility, label: 'Souplesse du matin', sub: d.mobility ? 'Faite' : 'Quelques minutes au réveil', xp: xpOf('mobility') }) : ''}
        ${isOn('sleep') ? `<div class="item static stack">
          <span class="box${sc.checks.sleep ? ' on' : ''}">${sc.checks.sleep ? icon.check() : ''}</span>
          <span class="lbl"><span class="t">Sommeil cette nuit</span></span>
          <span class="xp${sc.checks.sleep ? ' on' : ''}">${xpOf('sleep')}</span>
          <span class="mini-seg four" role="group" aria-label="Heures de sommeil">${sleepButtons(d)}</span>
        </div>` : ''}
        ${isOn('session') ? actItem({ checked: sc.checks.session, label: d.session === 'rest' ? 'Repos' : 'Séance', action: `<span class="mini-seg" role="group" aria-label="Séance ou repos">
            <button type="button" class="${d.session === 'done' ? 'on' : ''}" aria-pressed="${d.session === 'done'}" data-act="session" data-arg="done">Faite</button>
            <button type="button" class="${d.session === 'rest' ? 'on' : ''}" aria-pressed="${d.session === 'rest'}" data-act="session" data-arg="rest">Repos</button>
          </span>`, xp: xpOf('session'), on: sc.checks.session }) : ''}
        ${isOn('checkin') ? linkItem({ href: `#/forme/${key}`, checked: sc.checks.checkin, label: formeLabel, sub: formeSub, xp: xpOf('checkin') }) : ''}
        ${habits.map((h) => checkRow({ act: 'toggle-habit', arg: h.id, checked: !!d.habits[h.id], label: h.name, sub: 'Habitude perso', xp: d.habits[h.id] ? `+${XP.habit}` : XP.habit })).join('')}
      </div>

      ${isOn('session') ? `<a class="weekstrip" href="#/semaine/${wKey}">
        <span class="k">Semaine<br><b>${ws.done} / ${ws.planned} séances</b></span>
        <span class="boxes">${boxes.join('')}</span>
        <span class="go">${icon.next()}</span>
      </a>` : ''}

      <div class="sec-h trend-h"><h2>Tendances</h2>
        <span class="pseg" role="group" aria-label="Période">${PERIODS.map((p) =>
          `<button type="button" class="${p === period ? 'on' : ''}" aria-pressed="${p === period}" data-act="period" data-arg="${p}">${p} j</button>`).join('')}</span>
      </div>
      ${stepsChart(key, period)}
      ${summaryTiles(key, period)}
      <a class="morelink" href="#/tendances/${key}">Toutes mes tendances ${icon.next()}</a>
    </main>
    ${nav('jour')}`;
}

// ---------- Tendances ----------

export function tendancesView(key) {
  const back = key === ymd(today()) ? '#/jour' : `#/jour/${key}`;
  return `${pageHead({ back, kicker: esc(fmtLong(parseYmd(key))), title: 'Mes tendances' })}
    <main class="main">
      ${allTrends(key)}
      <p class="hint center">Une donnée manquante n’est jamais comptée comme zéro.</p>
    </main>
    ${nav('jour')}`;
}

// ---------- Forme (page courte) ----------

export function formeView(key) {
  const d = getDay(key);
  const back = key === ymd(today()) ? '#/jour' : `#/jour/${key}`;
  const zones = ZONES.map((z) => `<button type="button" class="chip${d.painZone === z ? ' on' : ''}" aria-pressed="${d.painZone === z}" data-act="zone" data-arg="${z}">${z}</button>`).join('');
  return `${pageHead({ back, kicker: esc(fmtLong(parseYmd(key))), title: 'Ma forme' })}
    <main class="main">
      <section class="card sec">
        <span class="lab">Fatigue <span class="muted">· 1 en pleine forme, 5 épuisé</span></span>
        ${segmented('Fatigue', [1, 2, 3, 4, 5], d.fatigue, 'fatigue')}
      </section>
      <section class="card sec">
        <span class="lab">Une douleur aujourd'hui ?</span>
        ${segmented('Douleur', [{ value: 'no', label: 'Non' }, { value: 'yes', label: 'Oui' }], d.pain === true ? 'yes' : d.pain === false ? 'no' : '', 'pain')}
        ${d.pain ? `<span class="lab">Où ?</span><div class="chips">${zones}</div>` : ''}
      </section>
      <a class="btn" href="${back}">Valider</a>
    </main>`;
}

// ---------- Saisie ----------

export function saisieView(key) {
  const t = getState().targets;
  const date = parseYmd(key);
  const sc = dayScore(key);
  const d = sc.day;
  const stepsTargetK = Math.max(1, Math.round(t.steps / 1000));
  const stepsK = d.steps ? Math.floor(d.steps / 1000) : 0;
  const back = key === ymd(today()) ? '#/jour' : `#/jour/${key}`;
  const zones = ZONES.map((z) => `<button type="button" class="chip${d.painZone === z ? ' on' : ''}" aria-pressed="${d.painZone === z}" data-act="zone" data-arg="${z}">${z}</button>`).join('');
  const waterLeft = Math.max(0, t.water - d.water);

  return `${pageHead({ back, kicker: esc(fmtLong(date)), title: 'Saisie du jour', right: `<span class="headxp">+${sc.total}</span>` })}
    <main class="main">
      ${isOn('mobility') ? `<section class="sec">
        <div class="sec-h"><h2>Souplesse du matin</h2></div>
        ${checkRow({ act: 'toggle-mobility', checked: d.mobility, label: d.mobility ? 'Faite ce matin' : 'Pas encore faite', sub: 'Mobilité, étirements, quelques minutes', xp: `+${XP.mobility}` })}
      </section>` : ''}

      ${isOn('steps') ? `<section class="sec">
        <div class="sec-h"><h2>Pas${fromHealth(d.src, 'steps')}</h2><span class="tag${sc.parts.steps ? ' ok' : ''}">${xpPlus(sc.parts.steps)} XP</span></div>
        <div class="bigfield">
          <input id="steps" class="input big" inputmode="numeric" data-input="steps" value="${d.steps ?? ''}" placeholder="0" aria-label="Nombre de pas">
          <span class="unit">/ ${fr(t.steps)} pas</span>
        </div>
        ${segs(Math.min(10, stepsTargetK), Math.min(10, Math.round(stepsK * Math.min(10, stepsTargetK) / stepsTargetK)))}
        <button type="button" class="btn ghost" data-act="steps-add" data-arg="1000">+ 1 000 pas</button>
        <p class="hint"><b>+${frDec(XP.steps / stepsTargetK)} XP tous les 1 000 pas</b>, jusqu'à ton objectif. ${d.src && d.src.steps === 'sante' ? 'Rempli par l’app Santé.' : 'Recopie le chiffre de l’app Santé ou de ta montre.'}</p>
      </section>` : ''}

      ${isOn('kcal') ? `<section class="sec">
        <div class="sec-h"><h2>Calories${fromHealth(d.src, 'kcal')}</h2><span class="tag${sc.checks.kcal ? ' ok' : ''}">${sc.checks.kcal ? `+${XP.kcal}` : '0'} XP</span></div>
        <div class="bigfield${d.kcal != null && !sc.checks.kcal ? ' warn' : ''}">
          <input id="kcal" class="input big" inputmode="numeric" data-input="kcal" value="${d.kcal ?? ''}" placeholder="0" aria-label="Calories">
          <span class="unit">kcal</span>
        </div>
        <p class="hint ${sc.checks.kcal ? 'ok' : d.kcal != null ? 'warn' : ''}">Fourchette ${fr(t.kcalMin)} – ${fr(t.kcalMax)} kcal</p>
      </section>` : ''}

      ${isOn('macros') ? `<section class="sec">
        <div class="sec-h"><h2>Macros${fromHealth({ macros: d.src && (d.src.protein || d.src.carbs || d.src.fat) }, 'macros')}</h2><span class="tag${sc.checks.macros ? ' ok' : ''}">${sc.checks.macros ? `+${XP.macros}` : '0'} XP</span></div>
        <div class="grid3">${MACROS.map((m) => `<div>
          <label class="lab" for="m-${m.id}">${m.label}${t[m.id] ? `<span class="muted"> · ${fr(t[m.id])}</span>` : ''}</label>
          <div class="bigfield sm"><input id="m-${m.id}" class="input" inputmode="decimal" data-input="${m.id}" value="${d[m.id] != null ? frDec(d[m.id]) : ''}" placeholder="—" aria-label="${m.label} en grammes"><span class="unit">g</span></div>
        </div>`).join('')}</div>
        <p class="hint"><b>+${XP.macros} XP si les 3 sont bonnes</b> : protéines atteintes, glucides et lipides à ± 5 %. ${d.src && (d.src.protein || d.src.carbs || d.src.fat) ? 'Rempli par l’app Santé (ton appli de nutrition).' : 'Recopie les totaux de ton appli de nutrition.'}${t.protein || t.carbs || t.fat ? '' : ' Fixe tes cibles dans Profil → Mes objectifs.'}</p>
      </section>` : ''}

      <section class="sec">
        <div class="sec-h"><h2>Énergie active${fromHealth(d.src, 'activeKcal')}</h2></div>
        <div class="bigfield">
          <input id="activeKcal" class="input big" inputmode="numeric" data-input="activeKcal" value="${d.activeKcal ?? ''}" placeholder="—" aria-label="Énergie active en kcal">
          <span class="unit">kcal</span>
        </div>
        <p class="hint">Calories brûlées en bougeant (anneau rouge de la montre).</p>
      </section>

      ${isOn('water') ? `<section class="sec">
        <div class="sec-h"><h2>Eau${fromHealth(d.src, 'water')}</h2><span class="tag${sc.checks.water ? ' ok' : ''}">${sc.checks.water ? `+${XP.water}` : '0'} XP</span></div>
        <div class="waterline"><span class="big">${frDec(d.water, 2)}</span><span class="unit">/ ${frDec(t.water, 2)} L</span></div>
        <div class="grid3">
          <button type="button" class="btn ghost" data-act="water-add" data-arg="0.25">+ 0,25 L</button>
          <button type="button" class="btn ghost" data-act="water-add" data-arg="0.5">+ 0,5 L</button>
          <button type="button" class="btn ghost" data-act="water-add" data-arg="-0.25">− 0,25 L</button>
        </div>
        <p class="hint ${sc.checks.water ? 'ok' : ''}">${sc.checks.water ? 'Objectif atteint' : `Encore ${frDec(waterLeft, 2)} L`}</p>
      </section>` : ''}

      ${isOn('sleep') ? `<section class="sec">
        <div class="sec-h"><h2>Sommeil cette nuit${fromHealth(d.src, 'sleep')}</h2><span class="tag${sc.checks.sleep ? ' ok' : ''}">${sc.checks.sleep ? `+${XP.sleep}` : '0'} XP</span></div>
        <div class="seg four" role="group" aria-label="Heures de sommeil">${sleepButtons(d)}</div>
      </section>` : ''}

      ${isOn('checkin') ? `<section class="sec">
        <div class="sec-h"><h2>Forme</h2><span class="tag${sc.checks.checkin ? ' ok' : ''}">${sc.checks.checkin ? `+${XP.checkin}` : '0'} XP</span></div>
        <span class="lab">Fatigue <span class="muted">· 1 en pleine forme, 5 épuisé</span></span>
        ${segmented('Fatigue', [1, 2, 3, 4, 5], d.fatigue, 'fatigue')}
        <span class="lab">Une douleur aujourd'hui ?</span>
        ${segmented('Douleur', [{ value: 'no', label: 'Non' }, { value: 'yes', label: 'Oui' }], d.pain === true ? 'yes' : d.pain === false ? 'no' : '', 'pain')}
        ${d.pain ? `<div class="chips">${zones}</div>` : ''}
      </section>` : ''}

      <a class="btn" href="${back}">Enregistrer · +${sc.total} XP</a>
    </main>`;
}

// ---------- Semaine ----------

function previousWeight(wKey) {
  let k = wKey;
  for (let i = 0; i < 12; i++) {
    k = ymd(addDays(parseYmd(k), -7));
    const w = getState().weeks[k];
    if (w && w.weight != null) return { weight: w.weight, week: isoWeek(parseYmd(k)) };
  }
  return null;
}

export function weekView(wKey) {
  const s = getState();
  const monday = parseYmd(wKey);
  const isCurrent = wKey === weekKey(today());
  const ws = weekScore(wKey);
  const w = ws.week;
  const doneDays = sessionsOfWeek(wKey);
  const all = ws.planned > 0 && ws.done >= ws.planned;

  const todayKey = ymd(today());
  const L = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const dayPick = L.map((letter, i) => {
    const k = ymd(addDays(monday, i));
    const on = doneDays.includes(k);
    const future = k > todayKey;
    return `<button type="button" class="dp${on ? ' on' : ''}${k === todayKey ? ' today' : ''}" data-act="session-day" data-arg="${k}" aria-pressed="${on}" aria-label="${esc(fmtShort(parseYmd(k)))}${on ? ', séance faite' : ''}"${future ? ' disabled' : ''}>
      <span>${letter}</span><b>${parseYmd(k).getDate()}</b><i>${on ? icon.check(12) : ''}</i>
    </button>`;
  }).join('');
  const slots = [];
  for (let i = 0; i < Math.max(ws.planned, doneDays.length); i++) slots.push(`<i class="${i < doneDays.length ? 'on' : ''}"></i>`);

  const prev = previousWeight(wKey);
  let delta = 'Une fois par semaine, à jeun au réveil';
  if (w.weight != null && prev) {
    const diff = Math.round((w.weight - prev.weight) * 10) / 10;
    delta = `${diff > 0 ? '+' : ''}${frDec(diff)} kg vs sem. ${prev.week}`;
  }

  const habits = s.habits.filter((h) => h.rhythm === 'week' && habitActiveOn(h, ymd(addDays(monday, 6))));
  const coachName = esc(s.coachName || 'Pierre');

  return `${pageHead({
      kicker: `Semaine ${isoWeek(monday)} · ${esc(weekRangeLabel(monday))}`,
      title: 'Ma semaine',
      right: `<div class="headnav">
        <button type="button" class="iconbtn sm" data-act="week-prev" aria-label="Semaine précédente">${icon.prev()}</button>
        <span class="headxp">+${ws.total}<small> / ${weekMax()}</small></span>
        <button type="button" class="iconbtn sm" data-act="week-next" aria-label="Semaine suivante"${isCurrent ? ' disabled' : ''}>${icon.next()}</button>
      </div>`
    })}
    <main class="main">
      ${isOn('session') ? `<section class="sec">
        <div class="sec-h"><h2>Séances</h2><span class="tag${all ? ' ok' : ''}">${all ? `+${XP.allSessions} XP gagnés` : `+${XP.allSessions} XP si toutes faites`}</span></div>
        <span class="lab">Combien de séances cette semaine ?</span>
        ${segmented('Séances prévues', [1, 2, 3, 4, 5, 6, 7], ws.planned, 'planned')}
        <span class="lab">Quels jours as-tu fait ta séance ?</span>
        <div class="daypick" role="group" aria-label="Jours de séance">${dayPick}</div>
        <div class="sesscount"><span class="slots">${slots.join('')}</span><b>${doneDays.length} / ${ws.planned}</b> faites${doneDays.length > ws.planned ? ` · ${doneDays.length - ws.planned} en plus` : ''}</div>
        <p class="hint">Touche le jour de ta séance, même plus tard dans la semaine. Touche encore pour l'enlever.</p>
      </section>` : ''}

      ${isOn('weight') ? `<section class="sec">
        <div class="sec-h"><h2>Pesée de la semaine${fromHealth(w.src, 'weight')}</h2><span class="tag${w.weight != null ? ' ok' : ''}">${w.weight != null ? `+${XP.weight}` : XP.weight} XP</span></div>
        <div class="grid2 mid">
          <div class="bigfield"><input class="input big" inputmode="decimal" data-input="weight" value="${w.weight != null ? frDec(w.weight) : ''}" placeholder="—" aria-label="Poids à jeun en kg"><span class="unit">kg</span></div>
          <p class="hint">${esc(delta)}</p>
        </div>
      </section>` : ''}

      ${isOn('video') || isOn('review') ? `<section class="sec">
        <div class="sec-h"><h2>Coach</h2></div>
        <div class="list">
          ${isOn('video') ? checkRow({ act: 'toggle-video', checked: w.video, label: `Vidéos envoyées à ${coachName}`, sub: 'Tes séries clés filmées', xp: w.video ? `+${XP.video}` : XP.video }) : ''}
          ${isOn('review') ? checkRow({ act: 'toggle-review', checked: !!w.sentAt, label: `Bilan de la semaine avec ${coachName}`, sub: 'Par message, appel ou en séance', xp: w.sentAt ? `+${XP.review}` : XP.review }) : ''}
        </div>
      </section>` : ''}

      ${habits.length ? `<section class="sec">
        <div class="sec-h"><h2>Mes habitudes de la semaine</h2></div>
        <div class="list">${habits.map((h) => checkRow({ act: 'toggle-habit', arg: h.id, checked: !!w.habits[h.id], label: h.name, xp: w.habits[h.id] ? `+${XP.habit}` : XP.habit })).join('')}</div>
      </section>` : ''}

      ${isOn('rehab') ? `<section class="sec">
        <div class="sec-h"><h2>Retour rehab</h2><span class="tag">Sans XP</span></div>
        ${checkRow({ act: 'toggle-rehab', checked: w.rehab, label: 'Rehab faite cette semaine', sub: 'Kiné, ostéo ou tes exercices de rehab' })}
      </section>` : ''}

      ${!['session', 'weight', 'video', 'review', 'rehab'].some(isOn) && !habits.length ? '<p class="hint center">Rien cette semaine. Active des routines dans <a href="#/habitudes">Mes habitudes</a>.</p>' : ''}

    </main>
    ${nav('semaine')}`;
}

// ---------- Mois ----------

export function monthView(mKey) {
  const s = getState();
  const first = parseMonth(mKey);
  const isCurrent = mKey === monthKey(today());
  const m = getMonth(mKey);
  const last = lastDayOfMonth(first);
  const habits = s.habits.filter((h) => h.rhythm === 'month' && habitActiveOn(h, ymd(last)));
  const created = parseYmd(s.createdAt);

  const history = [];
  for (let i = 1; i <= 6; i++) {
    const md = addMonths(first, -i);
    if (md < new Date(created.getFullYear(), created.getMonth(), 1)) break;
    const k = monthKey(md);
    const hm = getMonth(k);
    history.push(`<li><span>${esc(fmtMonth(md))}</span><span class="${hm.coachPaid ? 'ok' : 'muted'}">${hm.coachPaid ? `${icon.check(14)} Réglé${hm.paidAt ? ' le ' + esc(fmtDayMonth(new Date(hm.paidAt))) : ''}` : 'Non coché'}</span></li>`);
  }

  return `${pageHead({
      kicker: String(first.getFullYear()),
      title: esc(monthName(first)),
      right: `<div class="headnav">
        <button type="button" class="iconbtn sm" data-act="month-prev" aria-label="Mois précédent">${icon.prev()}</button>
        <button type="button" class="iconbtn sm" data-act="month-next" aria-label="Mois suivant"${isCurrent ? ' disabled' : ''}>${icon.next()}</button>
      </div>`
    })}
    <main class="main">
      ${isOn('coachPaid') ? `<section class="sec">
        <div class="sec-h"><h2>À faire ce mois-ci</h2></div>
        <button type="button" class="item bigcheck${m.coachPaid ? '' : ' hl'}" role="checkbox" aria-checked="${m.coachPaid}" data-act="toggle-paid">
          <span class="box lg${m.coachPaid ? ' on' : ' warn'}">${m.coachPaid ? icon.check(20) : ''}</span>
          <span class="lbl"><span class="t up">Payer le coach</span></span>
        </button>
      </section>` : ''}

      ${!isOn('coachPaid') && !habits.length ? '<p class="hint center">Rien ce mois-ci. Active des routines dans <a href="#/habitudes">Mes habitudes</a>.</p>' : ''}

      ${habits.length ? `<section class="sec">
        <div class="sec-h"><h2>Mes habitudes du mois</h2></div>
        <div class="list">${habits.map((h) => checkRow({ act: 'toggle-habit', arg: h.id, checked: !!m.habits[h.id], label: h.name, xp: m.habits[h.id] ? `+${XP.habit}` : XP.habit })).join('')}</div>
      </section>` : ''}

      ${history.length ? `<section class="sec">
        <div class="sec-h"><h2 class="muted">Mois précédents</h2></div>
        <ul class="history">${history.join('')}</ul>
      </section>` : ''}
    </main>
    ${nav('mois')}`;
}

// ---------- Social (prochainement) ----------

export function socialView(ui = {}) {
  const head = pageHead({ kicker: 'Les athlètes ONI', title: 'Social' });
  const wrap = (body) => `${head}<main class="main">${body}</main>${nav('communaute')}`;
  if (!cloud.enabled || !cloud.user) {
    return wrap(`<section class="card soon">
        <span class="soon-ic">${icon.people()}</span>
        <h2>Connecte-toi pour voir les autres</h2>
        <p>Niveaux, séries, classement de la semaine et bilans du jour des athlètes ONI.</p>
        ${cloud.enabled ? `<button type="button" class="btn google" data-act="login-google">${GOOGLE_G} Continuer avec Google</button>` : ''}
      </section>`);
  }
  if (social.status === 'off') {
    return wrap(`<section class="card soon"><span class="soon-ic">${icon.people()}</span>
        <h2>Bientôt disponible</h2><p>L'onglet Social n'est pas encore activé sur le serveur.</p></section>`);
  }
  const tab = ui.socialTab === 'semaine' ? 'semaine' : 'niveau';
  const list = ranking(tab);
  const me = cloud.user.id;
  const rows = list.map((p, i) => {
    const sc = todayScore(p);
    const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
    const main = tab === 'semaine' ? `${fr(p.weekXp)}<small> XP</small>` : `${fr(p.xp || 0)}<small> XP</small>`;
    return `<a class="ath${p.user_id === me ? ' me' : ''}" href="#/athlete/${esc(p.user_id)}">
      <span class="rk">${i + 1}</span>
      <span class="av">${esc(initials)}</span>
      <span class="who"><b>${esc(p.name)}${p.user_id === me ? ' <em>· toi</em>' : ''}</b>
        <small>Niv. ${Number(p.level) || 1}${p.streak ? ` · <span class="fl">${icon.flame()} ${Number(p.streak)} j</span>` : ''}</small></span>
      <span class="sc${sc ? ' ' + sc.cls : ''}" title="Score du jour">${sc ? sc.score : '—'}</span>
      <span class="xpv">${main}</span>
    </a>`;
  }).join('');
  const body = social.status === 'loading' && !list.length ? '<p class="hint center">Chargement…</p>'
    : social.status === 'error' && !list.length ? '<p class="hint center">Impossible de charger la liste. Vérifie ta connexion.</p>'
      : list.length ? `<div class="athlist">${rows}</div>` : '<p class="hint center">Personne pour l’instant.</p>';
  return wrap(`<div class="seg" role="group" aria-label="Classement">
      <button type="button" class="${tab === 'niveau' ? 'on' : ''}" aria-pressed="${tab === 'niveau'}" data-act="social-tab" data-arg="niveau">Niveau</button>
      <button type="button" class="${tab === 'semaine' ? 'on' : ''}" aria-pressed="${tab === 'semaine'}" data-act="social-tab" data-arg="semaine">Cette semaine</button>
    </div>
    <div class="athhead"><span>Athlète</span><span>Score du jour</span><span>${tab === 'semaine' ? 'XP semaine' : 'XP'}</span></div>
    ${body}
    <button type="button" class="btn ghost" data-act="social-refresh"${social.status === 'loading' ? ' disabled' : ''}>Actualiser</button>
    <p class="hint center">Ton prénom, ton niveau, ta série et ton bilan du jour sont visibles par les athlètes ONI connectés.</p>`);
}

// Fiche d'un athlète : son niveau et sa carte Daily Lock In du jour.
export function athleteView(id) {
  const p = findAthlete(id);
  const back = '#/communaute';
  if (!p) {
    return `${pageHead({ back, kicker: 'Social', title: 'Athlète' })}
      <main class="main"><p class="hint center">${social.status === 'loading' ? 'Chargement…' : 'Athlète introuvable.'}</p></main>${nav('communaute')}`;
  }
  const card = safeCard(p.card);
  const isToday = p.card_day === ymd(today());
  const wk = p.week_key === weekKeyOfToday() ? p.week_xp || 0 : 0;
  return `${pageHead({ back, kicker: `Niveau ${Number(p.level) || 1} · ${fr(p.xp || 0)} XP`, title: esc(p.name) })}
    <main class="main">
      <div class="grid3 athstats">
        <div class="card tile2"><span class="kicker">Niveau</span><b>${Number(p.level) || 1}</b></div>
        <div class="card tile2"><span class="kicker">Série</span><b>${Number(p.streak) || 0} j</b></div>
        <div class="card tile2"><span class="kicker">Semaine</span><b>${fr(wk)}</b><small>XP</small></div>
      </div>
      ${card ? `${isToday ? '' : `<p class="hint center">Pas encore de bilan aujourd’hui. Dernier bilan du ${esc(card.date)} :</p>`}${lockInCard(card)}`
        : '<p class="hint center">Pas encore de bilan.</p>'}
    </main>
    ${nav('communaute')}`;
}

// ---------- Habitudes ----------

export function habitsView(ui) {
  const mine = activeHabits();
  const rhythmLabel = { day: 'Chaque jour', week: 'Chaque semaine', month: 'Chaque mois' };
  const groups = [{ id: 'day', name: 'Chaque jour' }, { id: 'week', name: 'Chaque semaine' }, { id: 'month', name: 'Chaque mois' }];
  const toggle = (r) => {
    const on = isOn(r.id);
    return `<button type="button" class="item toggle" role="switch" aria-checked="${on}" data-act="routine" data-arg="${r.id}">
      <span class="lbl"><span class="t">${esc(r.name)}</span></span>
      <span class="xp${on ? ' on' : ''}">${esc(r.xp)}</span>
      <span class="switch${on ? ' on' : ''}" aria-hidden="true"><i></i></span>
    </button>`;
  };
  return `${pageHead({ back: '#/jour', kicker: 'Ta routine', title: 'Mes habitudes' })}
    <main class="main">
      <section class="sec">
        <div class="sec-h"><h2>De base</h2><span class="tag">Active ce qui te concerne</span></div>
        ${groups.map((g) => `<span class="lab">${g.name}</span>
        <div class="list">${ROUTINES.filter((r) => r.rhythm === g.id).map(toggle).join('')}</div>`).join('')}
      </section>

      <section class="sec">
        <div class="sec-h"><h2>Les miennes</h2><span class="tag">${mine.length}</span></div>
        ${mine.length ? `<div class="list">${mine.map((h) => `<div class="item static mine">
            <span class="lbl"><span class="t">${esc(h.name)}</span><span class="s">${rhythmLabel[h.rhythm]}</span></span>
            <span class="xp on">+${XP.habit}</span>
            <button type="button" class="iconbtn sm" data-act="habit-remove" data-arg="${esc(h.id)}" aria-label="Supprimer ${esc(h.name)}">${icon.close()}</button>
          </div>`).join('')}</div>` : '<p class="hint">Aucune pour l’instant. Crée la tienne juste en dessous.</p>'}
      </section>

      <section class="sec card new">
        <div class="sec-h"><h2>Créer une habitude</h2></div>
        <label class="lab" for="hname">Nom</label>
        <input id="hname" class="input" data-input="habit-name" data-live="1" value="${esc(ui.habitName)}" maxlength="40" placeholder="Ex. Lire 10 pages, gainage 2 min…">
        <span class="lab">Rythme</span>
        ${segmented('Rythme', [{ value: 'day', label: 'Jour' }, { value: 'week', label: 'Semaine' }, { value: 'month', label: 'Mois' }], ui.habitRhythm, 'habit-rhythm')}
        <button type="button" class="btn" data-act="habit-add">Ajouter à ma routine</button>
        <p class="hint">+${XP.habit} XP à chaque fois que tu la coches.</p>
      </section>
    </main>`;
}

// ---------- Profil ----------

function calendar() {
  const s = getState();
  const created = s.createdAt;
  const now = ymd(today());
  const startMonday = addDays(mondayOf(today()), -28);
  const rows = [];
  let validated = 0; let counted = 0;
  for (let w = 0; w < 5; w++) {
    const monday = addDays(startMonday, w * 7);
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const k = ymd(addDays(monday, i));
      let cls = 'f';
      if (k > now) cls = 'f';
      else if (k < created) cls = 'x';
      else {
        const sc = dayScore(k);
        if (k === now && !sc.complete) cls = sc.base > 0 ? 'p t' : 't';
        else if (sc.complete) cls = 'c';
        else if (sc.base > 0) cls = 'p';
        else cls = 'm';
        if (k !== now) { counted++; if (sc.complete) validated++; }
        if (k === now && sc.complete) { counted++; validated++; }
      }
      cells.push(`<i class="${cls}"></i>`);
    }
    rows.push(`<div class="calrow"><span>S${isoWeek(monday)}</span>${cells.join('')}</div>`);
  }
  const pct = counted ? Math.round((validated / counted) * 100) : 0;
  return { html: rows.join(''), pct, counted };
}

export function profileView(env) {
  const s = getState();
  const p = s.profile || { name: '' };
  const initials = (p.name || 'ONI').split(/\s+/).map((x) => x.charAt(0)).join('').slice(0, 2).toUpperCase();
  const xp = totalXp();
  const lv = levelOf(xp);
  const st = streaks();
  const cal = calendar();

  return `<header class="top profile">
      <span class="avatar">${esc(initials)}</span>
      <div class="head-txt"><h1 class="title">${esc(p.name || 'Athlète')}</h1><div class="kicker">ONI Coaching</div></div>
    </header>
    <main class="main">
      <section class="card rankcard">
        <div class="xprow">
          <div><div class="kicker">Mon niveau</div><div class="rankname">Niveau ${lv.level}</div></div>
          <div class="big">${fr(xp)}<small> XP</small></div>
        </div>
        <div class="bar"><i style="width:${Math.round(lv.pct * 100)}%"></i></div>
        <p class="hint lvlhint">${fr(lv.toNext)} XP avant le niveau ${lv.level + 1}</p>
      </section>

      <div class="stats">
        <div class="card"><b class="red">${st.current} j</b><span>Série actuelle</span></div>
        <div class="card"><b>${st.best} j</b><span>Meilleure série</span></div>
        <div class="card"><b>${st.jokerLeft}</b><span>Joker dispo</span></div>
      </div>

      <section class="sec">
        <div class="sec-h"><h2>5 dernières semaines</h2><span class="tag">${cal.counted ? `${cal.pct} % de jours complets` : ''}</span></div>
        <div class="calrow head"><span></span><b>L</b><b>M</b><b>M</b><b>J</b><b>V</b><b>S</b><b>D</b></div>
        <div class="cal">${cal.html}</div>
        <div class="legend"><span><i class="c"></i>Complète</span><span><i class="p"></i>Partielle</span><span><i class="m"></i>Rien</span><span><i class="t"></i>Aujourd'hui</span></div>
      </section>

      ${accountBlock()}
      ${healthBlock(env)}
      ${reminderBlock(env)}

      <section class="sec">
        <div class="menu">
          <a href="#/objectifs">Mes objectifs et mon profil<span>›</span></a>
          <a href="#/habitudes">Mes habitudes<span>›</span></a>
          ${env.canInstall ? '<button type="button" data-act="install">Installer l’app sur ce téléphone<span>›</span></button>' : ''}
          <button type="button" data-act="export">${icon.download()} Exporter mes données<span>›</span></button>
          <button type="button" data-act="import">${icon.upload()} Importer une sauvegarde<span>›</span></button>
        </div>
        ${env.iosHint ? '<p class="hint card iosnote">Sur iPhone : touche <b>Partager</b> dans Safari puis <b>« Sur l’écran d’accueil »</b> pour installer ONI Habits.</p>' : ''}
        <p class="hint">${cloud.user
          ? 'Tes données sont sur ce téléphone et sauvegardées sur ton compte.'
          : 'Tes données restent sur ce téléphone. Connecte-toi ou exporte-les de temps en temps pour les garder en sécurité.'}</p>
        <input type="file" id="import-file" accept="application/json,.json" hidden>
      </section>
    </main>
    ${nav('profil')}`;
}

// ---------- Objectifs ----------

export function targetsView() {
  const s = getState();
  const p = s.profile || {};
  return `${pageHead({ back: '#/profil', kicker: 'Réglages', title: 'Mes objectifs' })}
    <main class="main">
      <section class="sec card form">
        <div class="sec-h"><h2>Profil</h2></div>
        <label class="lab" for="p-name">Prénom</label>
        <input id="p-name" class="input" data-input="p-name" value="${esc(p.name || '')}">
        <label class="lab" for="p-coach">Prénom du coach</label>
        <input id="p-coach" class="input" data-input="coach-name" value="${esc(s.coachName || 'Pierre')}">
        <label class="lab" for="p-start">Début du suivi <span class="muted">· semaine 1 du bilan</span></label>
        <input id="p-start" class="input" type="date" data-input="program-start" value="${esc(s.programStart || s.createdAt || '')}" max="${ymd(today())}">
      </section>

      <section class="sec card form">
        <div class="sec-h"><h2>Objectifs</h2><span class="tag">Ceux de ton coach</span></div>
        ${targetFields(s.targets)}
      </section>

      <section class="sec">
        <button type="button" class="btn ghost danger" data-act="reset">Tout effacer sur ce téléphone</button>
      </section>
    </main>`;
}
