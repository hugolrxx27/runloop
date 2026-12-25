// Notifications sur iPhone (Web Push, VAPID). Le message part sans contenu : l'app va chercher l'alerte
// avec ta session, donc rien de confidentiel ne transite chez Apple ou Google.
import { lireValeur, ecrireValeur } from './reglages.js';

const b64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const HOTES = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

export const adressePush = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOTES.test(x.hostname) ? x.href : null; } catch { return null; } };

export async function clePush(db) {
  let k = lireValeur(db, 'vapid');
  if (!k) {
    const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    k = { publique: b64(await crypto.subtle.exportKey('raw', p.publicKey)), privee: await crypto.subtle.exportKey('jwk', p.privateKey) };
    ecrireValeur(db, 'vapid', k);
  }
  return k;
}

export async function pousser(db) {
  const abonnes = db.tous('SELECT url FROM abonnements');
  if (!abonnes.length) return 0;
  const k = await clePush(db);
  const cle = await crypto.subtle.importKey('jwk', k.privee, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = (o) => b64(new TextEncoder().encode(JSON.stringify(o)));
  let envoyes = 0;
  for (const { url } of abonnes) {
    const base = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: new URL(url).origin, exp: Math.floor(db.maintenant() / 1000) + 12 * 3600, sub: lireValeur(db, 'origine', 'https://agence.workers.dev') });
    const jeton = base + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, new TextEncoder().encode(base)));
    try {
      const r = await fetch(url, { method: 'POST', headers: { authorization: `vapid t=${jeton}, k=${k.publique}`, ttl: '86400', urgency: 'normal', 'content-length': '0' }, signal: AbortSignal.timeout(10_000) });
      if (r.status === 404 || r.status === 410) db.ecrire('DELETE FROM abonnements WHERE url=?', url);
      else if (r.ok) envoyes++;
    } catch { /* L'alerte reste visible dans l'app. */ }
  }
  return envoyes;
}
