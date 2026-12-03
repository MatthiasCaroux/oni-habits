// @ts-nocheck
// Fonction « rappel » (Supabase Edge Function).
// Appelée toutes les 10 minutes par le cron : envoie le rappel du soir aux athlètes
// dont la journée n'est pas complète. Appelée par l'app avec { test: true } : envoie
// une notification d'essai au compte connecté.
//
// Secrets à définir (Edge Functions > Secrets) : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET.
// « Verify JWT » doit être désactivé : la fonction vérifie elle-même qui l'appelle.

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const SITE = 'https://oni-habits.vercel.app';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// ---------- Rappel du soir : ce qui reste à faire ----------

const NAMES = {
  mobility: 'Souplesse', steps: 'Pas', kcal: 'Calories', water: 'Eau',
  sleep: 'Sommeil', session: 'Séance', checkin: 'Forme'
};
const TARGETS = { steps: 10000, kcalMin: 2000, kcalMax: 2400, water: 2 };

// Même règle que l'app (js/xp.js, dayScore) : une routine désactivée ne compte pas.
function remaining(state, dayKey) {
  const t = { ...TARGETS, ...(state.targets || {}) };
  const routines = state.routines || {};
  const d = (state.days || {})[dayKey] || {};
  const done = {
    mobility: !!d.mobility,
    steps: d.steps != null && d.steps >= t.steps,
    kcal: d.kcal != null && d.kcal >= t.kcalMin && d.kcal <= t.kcalMax,
    water: (d.water || 0) >= t.water,
    sleep: d.sleep != null,
    session: d.session === 'done' || d.session === 'rest',
    checkin: d.fatigue != null
  };
  return Object.keys(NAMES).filter((k) => routines[k] !== false && !done[k]).map((k) => NAMES[k]);
}

// Date (AAAA-MM-JJ) et minutes depuis minuit dans le fuseau de l'athlète.
function localNow(tz) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date());
  } catch (e) {
    return localNow('Europe/Paris');
  }
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

function toMin(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 20 * 60;
}

function message(left) {
  if (left.length === 1) return `Il te reste : ${left[0]}. Allez, on boucle la journée.`;
  return `Il te reste ${left.length} routines : ${left.join(', ')}.`;
}

// ---------- Web Push (RFC 8291 et 8292), sans dépendance ----------
// webpush:start

const enc = new TextEncoder();
const b64uToBytes = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const bytesToB64u = (bytes) => {
  let s = '';
  new Uint8Array(bytes).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const concat = (...arrs) => {
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let i = 0;
  arrs.forEach((a) => { out.set(a, i); i += a.length; });
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// Chiffre le message pour un téléphone (aes128gcm).
async function encryptPayload(sub, text) {
  const uaPublic = b64uToBytes(sub.p256dh);
  const authSecret = b64uToBytes(sub.auth);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = concat(enc.encode(text), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));

  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

// Signature VAPID : prouve au service de notifications (Apple, Google…) que l'envoi vient de nous.
async function vapidHeader(endpoint, publicKey, privateKey) {
  const pub = b64uToBytes(publicKey);
  const jwk = {
    kty: 'EC', crv: 'P-256', d: privateKey,
    x: bytesToB64u(pub.slice(1, 33)), y: bytesToB64u(pub.slice(33, 65)), ext: true
  };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = bytesToB64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = bytesToB64u(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: SITE
  })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${bytesToB64u(sig)}, k=${publicKey}`;
}

async function sendPush(sub, data, vapid) {
  const body = await encryptPayload(sub, JSON.stringify(data));
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, vapid.publicKey, vapid.privateKey),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '14400',
      Urgency: 'normal'
    },
    body
  });
}

// webpush:end
// ---------- Serveur ----------

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const sb = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false }
  });
  const vapid = { publicKey: Deno.env.get('VAPID_PUBLIC_KEY'), privateKey: Deno.env.get('VAPID_PRIVATE_KEY') };
  const body = await req.json().catch(() => ({}));

  // Envoie à tous les téléphones d'un compte ; oublie ceux qui ont retiré l'autorisation.
  async function notifyUser(subs, data) {
    let sent = 0;
    for (const s of subs) {
      try {
        const res = await sendPush(s, data, vapid);
        if (res.status === 404 || res.status === 410) {
          await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
        } else if (res.ok) {
          sent++;
        } else {
          console.warn('Envoi refusé', res.status, await res.text());
        }
      } catch (e) {
        console.warn('Envoi impossible', e);
      }
    }
    return sent;
  }

  // Notification d'essai, demandée depuis l'app par l'athlète connecté.
  if (body.test) {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await sb.auth.getUser(token);
    if (!who || !who.user) return json({ error: 'non connecté' }, 401);
    const { data: subs } = await sb.from('push_subscriptions').select('*').eq('user_id', who.user.id);
    const sent = await notifyUser(subs || [], { title: 'ONI Habits', body: 'Les rappels marchent. À ce soir 💪', url: '/#/jour' });
    return json({ sent });
  }

  // Passage du cron.
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return json({ error: 'interdit' }, 403);

  const { data: subs, error } = await sb.from('push_subscriptions').select('*');
  if (error) return json({ error: error.message }, 500);
  const byUser = {};
  (subs || []).forEach((s) => { (byUser[s.user_id] = byUser[s.user_id] || []).push(s); });
  const ids = Object.keys(byUser);
  if (!ids.length) return json({ users: 0 });

  const [{ data: states }, { data: done }] = await Promise.all([
    sb.from('user_state').select('user_id, data').in('user_id', ids),
    sb.from('reminder_sent').select('user_id, day').in('user_id', ids)
  ]);
  const lastDay = Object.fromEntries((done || []).map((r) => [r.user_id, r.day]));

  let sent = 0;
  for (const row of states || []) {
    const st = row.data || {};
    const r = st.reminder || {};
    if (!r.on) continue;
    const now = localNow(st.tz || 'Europe/Paris');
    const at = toMin(r.time);
    // Fenêtre de 2 h après l'heure choisie, au cas où un passage du cron saute.
    if (now.min < at || now.min > at + 120) continue;
    if (lastDay[row.user_id] === now.day) continue;
    await sb.from('reminder_sent').upsert({ user_id: row.user_id, day: now.day });
    const left = remaining(st, now.day);
    if (!left.length) continue;
    // Le toucher ouvre le bilan du jour : on y voit tout de suite ce qui manque.
    sent += await notifyUser(byUser[row.user_id], { title: 'ONI Habits', body: message(left), url: '/#/bilan' });
  }
  return json({ users: ids.length, sent });
});
