// Porte d'entrée : limite les requêtes, puis confie tout à l'unique Durable Object « Agence ».
export { Agence } from './agence.js';

const objet = (env) => env.AGENCE.get(env.AGENCE.idFromName('principale'));
const refus = (statut, erreur) => Response.json({ erreur }, { status: statut });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const ip = req.headers.get('cf-connecting-ip') ?? 'local';
    const sensible = url.pathname === '/api/connexion' || (url.pathname.startsWith('/api/public/') && req.method === 'POST');
    const limite = sensible ? env.LIMITE_PUBLIC : env.LIMITE;
    if (limite && !(await limite.limit({ key: ip })).success) return refus(429, 'Trop de requêtes. Réessaie dans une minute.');
    // Aucune écriture acceptée depuis un autre site.
    const origine = req.headers.get('origin');
    if (req.method !== 'GET' && origine && origine !== url.origin) return refus(403, 'Origine refusée.');
    if (Number(req.headers.get('content-length') ?? 0) > 200_000) return refus(413, 'Contenu trop volumineux.');
    return objet(env).fetch(req);
  },
  async scheduled(_evt, env) {
    await objet(env).chienDeGarde();
  },
};
