// Accès : code à forte entropie, sessions révocables. Le code n'est jamais stocké, seulement son empreinte.
import { lireValeur, ecrireValeur, Refus } from './reglages.js';

const JOUR = 86400_000, DUREE = 60 * JOUR;
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((o) => o.toString(16).padStart(2, '0')).join('');
export const jetonAleatoire = () => [...crypto.getRandomValues(new Uint8Array(24))].map((o) => o.toString(16).padStart(2, '0')).join('');
const normal = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function egal(a, b) {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return d === 0;
}

// Pas de blocage global : il permettrait à un inconnu de t'enfermer dehors. Le code fait plus de 120 bits et chaque adresse IP est limitée.
export async function verifierCode(db, env, code) {
  const attendu = lireValeur(db, 'code') ?? env.CODE_INITIAL_SHA256;
  const bon = Boolean(attendu) && egal(await sha(normal(code)), attendu);
  if (!bon) throw new Refus('Code incorrect.', 401);
}

export async function ouvrirSession(db, appareil) {
  const jeton = jetonAleatoire(), t = db.maintenant();
  db.ecrire('INSERT INTO sessions(jeton,expire,appareil,cree) VALUES(?,?,?,?)', await sha(jeton), t + DUREE, String(appareil ?? '').slice(0, 120), t);
  return `agence=${jeton}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DUREE / 1000}`;
}

export async function session(db, req) {
  const jeton = req.headers.get('cookie')?.match(/(?:^|;\s*)agence=([0-9a-f]{48})/)?.[1];
  return jeton ? db.un('SELECT * FROM sessions WHERE jeton=? AND expire>?', await sha(jeton), db.maintenant()) : null;
}

export async function renouvelerCode(db) {
  // Tirage sans biais : les octets hors du plus grand multiple de 30 sont rejetés.
  let c = '';
  while (c.length < 25) for (const o of crypto.getRandomValues(new Uint8Array(32))) if (o < 240 && c.length < 25) c += ALPHABET[o % 30];
  ecrireValeur(db, 'code', await sha(c));
  db.ecrire('DELETE FROM sessions');
  return c.match(/.{5}/g).join('-');
}
