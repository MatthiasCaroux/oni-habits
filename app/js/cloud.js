// Compte et sauvegarde en ligne (Supabase).
// Le téléphone reste la source principale : l'app marche hors ligne, et chaque changement
// est envoyé sur le compte dès que possible. Sur un autre téléphone, se connecter suffit
// pour tout récupérer.

import { SUPABASE_ANON_KEY, SUPABASE_URL, VAPID_PUBLIC_KEY } from './config.js';
import { getState, hasLocalData, replaceState, subscribe } from './store.js';

// Chargé à la demande : sans réseau ni compte, l'app n'en a pas besoin.
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const TABLE = 'user_state';
const LINK_KEY = 'oni-habits:account'; // compte déjà synchronisé sur ce téléphone

export const cloud = {
  enabled: !!(SUPABASE_URL && SUPABASE_ANON_KEY),
  ready: false, // session vérifiée (ou impossible à vérifier hors ligne)
  user: null,
  status: 'off', // off | syncing | ok | offline | error
  lastSync: null,
  handoff: null, // 'sent' : cette page Safari a passé la connexion à l'app installée
  authError: null
};

let sb = null;
let notify = () => {};
let pushTimer = null;
let pulling = false;

export function onCloudChange(fn) { notify = fn; }
export const refresh = () => notify();

// Appelés après chaque synchro réussie du compte (ex. données de l'app Santé).
const afterPull = [];
export function onPulled(fn) { afterPull.push(fn); }

export const getClient = () => client();

function setStatus(s) { cloud.status = s; notify(); }

async function client() {
  if (sb) return sb;
  const { createClient } = await import(SDK);
  // detectSessionInUrl coupé : le retour de Google est traité à la main (voir handleReturn).
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  return sb;
}

// ---------- Retour de la page Google ----------
// Sur iPhone, l'app installée ouvre Google dans une fenêtre Safari qui n'a pas accès aux
// données de l'app. Cette fenêtre dépose alors le code de retour dans Supabase
// (supabase/handoff.sql) et l'app le récupère pour finir la connexion elle-même.

const HANDOFF_KEY = 'oni-habits:handoff'; // { id, at } : connexion lancée depuis ce téléphone
const HANDOFF_TTL = 10 * 60 * 1000;
const VERIFIER_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token-code-verifier`;
let handoffTimer = null;

function readHandoff() {
  try {
    const h = JSON.parse(localStorage.getItem(HANDOFF_KEY) || 'null');
    if (h && h.id && Date.now() - h.at < HANDOFF_TTL) return h;
    localStorage.removeItem(HANDOFF_KEY);
  } catch (e) { /* rien */ }
  return null;
}
function clearHandoff() {
  try { localStorage.removeItem(HANDOFF_KEY); } catch (e) { /* rien */ }
  clearInterval(handoffTimer);
  handoffTimer = null;
}
function hasVerifier() { try { return !!localStorage.getItem(VERIFIER_KEY); } catch (e) { return false; } }

// La page vient d'être ouverte par Google (?code=…&h=…).
async function handleReturn(c) {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const h = params.get('h');
  const failed = params.get('error_description') || params.get('error');
  if (!code && !failed) return;
  history.replaceState(null, '', location.pathname + (location.hash || '#/jour'));
  if (failed) { cloud.authError = failed; return; }
  const mine = readHandoff();
  if (hasVerifier() && (!h || (mine && mine.id === h))) {
    // Même contexte que celui qui a lancé la connexion : on termine ici.
    const { error } = await c.auth.exchangeCodeForSession(code);
    if (error) cloud.authError = error.message;
    clearHandoff();
  } else if (h) {
    // Fenêtre Safari séparée : on passe le code à l'app installée.
    const { error } = await c.rpc('put_handoff', { p_id: h, p_code: code });
    if (error) cloud.authError = error.message; else cloud.handoff = 'sent';
  } else {
    cloud.authError = 'Connexion à refaire depuis l\'app.';
  }
}

// L'app installée vérifie si la fenêtre Safari lui a laissé le code.
async function claimHandoff() {
  const h = readHandoff();
  if (!h || cloud.user || !sb) { if (!h) clearHandoff(); return; }
  const { data: code, error } = await sb.rpc('take_handoff', { p_id: h.id });
  if (error || !code) return;
  clearHandoff();
  const res = await sb.auth.exchangeCodeForSession(code);
  if (res.error) { cloud.authError = res.error.message; notify(); }
}

function watchHandoff() {
  if (handoffTimer || !readHandoff()) return;
  claimHandoff();
  handoffTimer = setInterval(() => { if (document.visibilityState === 'visible') claimHandoff(); }, 2000);
}

// Session ouverte ailleurs avec le même stockage (Android : onglet Chrome de connexion).
async function recheckSession() {
  if (!sb || cloud.user) return;
  const { data } = await sb.auth.getSession();
  if (data.session) {
    cloud.user = data.session.user;
    clearHandoff();
    notify();
    pull();
  }
}

function linkedUser() { try { return localStorage.getItem(LINK_KEY); } catch (e) { return null; } }
function setLinkedUser(id) { try { if (id) localStorage.setItem(LINK_KEY, id); else localStorage.removeItem(LINK_KEY); } catch (e) { /* rien */ } }

export async function initCloud() {
  if (!cloud.enabled) return;
  subscribe((state, origin) => { if (origin !== 'remote') schedulePush(); });
  window.addEventListener('online', () => push());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { push(); return; }
    if (cloud.user) pull();
    else recheckSession().then(claimHandoff).catch(() => {});
  });
  try {
    const c = await client();
    c.auth.onAuthStateChange((event, session) => {
      const u = session ? session.user : null;
      const changed = (u && u.id) !== (cloud.user && cloud.user.id);
      cloud.user = u;
      if (u) clearHandoff();
      if (changed && u) pull();
      if (!u) cloud.status = 'off';
      notify();
    });
    await handleReturn(c);
    const { data } = await c.auth.getSession();
    cloud.user = data.session ? data.session.user : null;
    cloud.ready = true;
    notify();
    if (cloud.user) { await pull(); refreshPush(); } else watchHandoff();
  } catch (e) {
    cloud.status = 'offline';
  }
  cloud.ready = true;
  notify();
}

// Prénom donné par Google, pour préremplir l'accueil.
export function accountFirstName() {
  const m = (cloud.user && cloud.user.user_metadata) || {};
  return m.given_name || (m.full_name || m.name || '').split(' ')[0] || '';
}

async function pull() {
  if (!cloud.user || !sb || pulling) return;
  if (!navigator.onLine) { setStatus('offline'); return; }
  pulling = true;
  setStatus('syncing');
  try {
    const { data, error } = await sb.from(TABLE).select('data, updated_at').eq('user_id', cloud.user.id).maybeSingle();
    if (error) throw error;
    const local = getState();
    const localAt = Date.parse(local.updatedAt || 0) || 0;
    if (!data) {
      await push(true); // premier envoi de ce compte
    } else {
      const remoteAt = Date.parse(data.updated_at) || 0;
      const firstTimeHere = linkedUser() !== cloud.user.id;
      if (!hasLocalData()) {
        replaceState(data.data);
      } else if (firstTimeHere && Math.abs(remoteAt - localAt) > 1000) {
        // Ce téléphone a ses propres données et le compte aussi : on demande.
        const keepAccount = window.confirm('Ton compte a déjà des données. OK : garder celles du compte. Annuler : garder celles de ce téléphone.');
        if (keepAccount) replaceState(data.data); else await push(true);
      } else if (remoteAt > localAt) {
        replaceState(data.data);
      } else if (localAt > remoteAt) {
        await push(true);
      }
    }
    setLinkedUser(cloud.user.id);
    cloud.lastSync = new Date();
    setStatus('ok');
    afterPull.forEach((fn) => Promise.resolve().then(fn).catch((e) => console.warn('Après synchro', e)));
  } catch (e) {
    console.warn('Synchro impossible', e);
    setStatus(navigator.onLine ? 'error' : 'offline');
  } finally {
    pulling = false;
  }
}

function schedulePush() {
  if (!cloud.user) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => push(), 1500);
}

async function push(inPull = false) {
  if (!cloud.user || !sb) return;
  if (!navigator.onLine) { setStatus('offline'); return; }
  const s = getState();
  if (!inPull) setStatus('syncing');
  const { error } = await sb.from(TABLE).upsert({
    user_id: cloud.user.id,
    data: s,
    updated_at: s.updatedAt || new Date().toISOString()
  });
  if (error) {
    console.warn('Envoi impossible', error);
    if (inPull) throw error;
    setStatus('error');
    return;
  }
  cloud.lastSync = new Date();
  if (!inPull) setStatus('ok');
}

export const syncNow = () => pull();

export async function signInGoogle() {
  const c = await client();
  const id = crypto.randomUUID();
  const { data, error } = await c.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/?h=${id}`, skipBrowserRedirect: true }
  });
  if (error) throw error;
  try { localStorage.setItem(HANDOFF_KEY, JSON.stringify({ id, at: Date.now() })); } catch (e) { /* rien */ }
  cloud.authError = null;
  watchHandoff();
  location.assign(data.url);
}

// ---------- Notifications (rappel du soir) ----------
// Le téléphone s'inscrit une fois ; c'est le serveur qui décide d'envoyer le rappel.

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushPermission = () => (pushSupported() ? Notification.permission : 'unsupported');

function keyBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function currentSub() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function saveSub(sub) {
  const j = sub.toJSON();
  const c = await client();
  const { error } = await c.from('push_subscriptions').upsert({
    endpoint: j.endpoint, user_id: cloud.user.id, p256dh: j.keys.p256dh, auth: j.keys.auth
  });
  if (error) throw error;
}

// À appeler depuis un appui de l'athlète (obligatoire sur iPhone).
export async function enablePush() {
  if (!cloud.user) throw new Error('non connecté');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('refusé');
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error('pas de service worker');
  const sub = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  await saveSub(sub);
}

// Au lancement : l'adresse d'envoi d'un téléphone peut changer, on la renvoie.
async function refreshPush() {
  try {
    if (!cloud.user || pushPermission() !== 'granted') return;
    const sub = await currentSub();
    if (sub) await saveSub(sub);
  } catch (e) { /* rien : on réessaiera au prochain lancement */ }
}

async function removePush() {
  try {
    const sub = await currentSub();
    if (sub && sb) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  } catch (e) { /* rien */ }
}

export async function testPush() {
  const c = await client();
  const { data, error } = await c.functions.invoke('rappel', { body: { test: true } });
  if (error) throw error;
  return (data && data.sent) || 0;
}

export async function signOut() {
  const c = await client();
  await push().catch(() => {});
  await removePush();
  await c.auth.signOut();
  cloud.user = null;
  cloud.status = 'off';
  setLinkedUser(null);
  notify();
}
