// Schéma et accès à la base SQLite du Durable Object.
const MIGRATIONS = [
  `CREATE TABLE reglages(cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
   CREATE TABLE taches(id INTEGER PRIMARY KEY, type TEXT NOT NULL, charge TEXT NOT NULL, etat TEXT NOT NULL DEFAULT 'attente', priorite INTEGER NOT NULL DEFAULT 5, essais INTEGER NOT NULL DEFAULT 0, apres INTEGER NOT NULL, cle TEXT UNIQUE, erreur TEXT, resultat TEXT, cree INTEGER NOT NULL, maj INTEGER NOT NULL);
   CREATE INDEX taches_file ON taches(etat, apres);
   CREATE TABLE opportunites(id INTEGER PRIMARY KEY, source TEXT NOT NULL, url TEXT, titre TEXT NOT NULL, texte TEXT NOT NULL, client TEXT, client_id INTEGER, budget_min REAL, budget_max REAL, devise TEXT, budget_type TEXT, publie INTEGER, expire INTEGER, empreinte TEXT NOT NULL UNIQUE, etat TEXT NOT NULL DEFAULT 'nouvelle', analyse TEXT, decision TEXT, score INTEGER, raison TEXT, fictif INTEGER NOT NULL DEFAULT 0, cree INTEGER NOT NULL, maj INTEGER NOT NULL);
   CREATE INDEX opportunites_etat ON opportunites(etat, score);
   CREATE TABLE candidatures(id INTEGER PRIMARY KEY, opportunite_id INTEGER NOT NULL UNIQUE, texte TEXT NOT NULL, langue TEXT, livrables TEXT NOT NULL, questions TEXT NOT NULL, prix REAL NOT NULL, devise TEXT NOT NULL, delai INTEGER NOT NULL, controle TEXT NOT NULL, etat TEXT NOT NULL, envoyee INTEGER, repondue INTEGER, fictif INTEGER NOT NULL DEFAULT 0, cree INTEGER NOT NULL, maj INTEGER NOT NULL);
   CREATE TABLE clients(id INTEGER PRIMARY KEY, nom TEXT NOT NULL, contact TEXT, langue TEXT, source TEXT, jeton TEXT UNIQUE, note TEXT, fictif INTEGER NOT NULL DEFAULT 0, cree INTEGER NOT NULL, maj INTEGER NOT NULL);
   CREATE TABLE messages(id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, commande_id INTEGER, auteur TEXT NOT NULL, texte TEXT NOT NULL, etat TEXT NOT NULL, intention TEXT, cree INTEGER NOT NULL);
   CREATE INDEX messages_client ON messages(client_id, id);
   CREATE TABLE commandes(id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, opportunite_id INTEGER, titre TEXT NOT NULL, brief TEXT NOT NULL, langue TEXT, prix REAL NOT NULL, devise TEXT NOT NULL, etat TEXT NOT NULL, plan TEXT, echeance INTEGER, revisions INTEGER NOT NULL DEFAULT 0, fictif INTEGER NOT NULL DEFAULT 0, cree INTEGER NOT NULL, maj INTEGER NOT NULL);
   CREATE TABLE livrables(id INTEGER PRIMARY KEY, commande_id INTEGER NOT NULL, agent TEXT NOT NULL, titre TEXT NOT NULL, fichier TEXT NOT NULL, consigne TEXT NOT NULL, criteres TEXT NOT NULL, contenu TEXT, version INTEGER NOT NULL DEFAULT 0, controle TEXT, etat TEXT NOT NULL DEFAULT 'a_faire', maj INTEGER NOT NULL);
   CREATE INDEX livrables_commande ON livrables(commande_id);
   CREATE TABLE finances(id INTEGER PRIMARY KEY, commande_id INTEGER, type TEXT NOT NULL, montant_eur REAL NOT NULL, note TEXT, fictif INTEGER NOT NULL DEFAULT 0, cree INTEGER NOT NULL);
   CREATE TABLE journal(id INTEGER PRIMARY KEY, acteur TEXT NOT NULL, action TEXT NOT NULL, detail TEXT, cree INTEGER NOT NULL);
   CREATE TABLE alertes(id INTEGER PRIMARY KEY, niveau TEXT NOT NULL, titre TEXT NOT NULL, texte TEXT NOT NULL, lien TEXT, lue INTEGER NOT NULL DEFAULT 0, cree INTEGER NOT NULL);
   CREATE TABLE conso(jour TEXT NOT NULL, usage TEXT NOT NULL, modele TEXT NOT NULL, agent TEXT NOT NULL DEFAULT '', appels INTEGER NOT NULL, entree INTEGER NOT NULL, sortie INTEGER NOT NULL, neurones REAL NOT NULL, PRIMARY KEY(jour, usage, modele, agent));
   CREATE TABLE cache_ia(cle TEXT PRIMARY KEY, valeur TEXT NOT NULL, cree INTEGER NOT NULL);
   CREATE TABLE sessions(jeton TEXT PRIMARY KEY, expire INTEGER NOT NULL, appareil TEXT, cree INTEGER NOT NULL);
   CREATE TABLE abonnements(url TEXT PRIMARY KEY, cree INTEGER NOT NULL);
   CREATE TABLE sauvegardes(id INTEGER PRIMARY KEY, motif TEXT NOT NULL, contenu TEXT NOT NULL, cree INTEGER NOT NULL);
   CREATE TABLE bilans(jour TEXT PRIMARY KEY, contenu TEXT NOT NULL, cree INTEGER NOT NULL);
   CREATE TABLE sources(id TEXT PRIMARY KEY, dernier INTEGER, vues INTEGER NOT NULL DEFAULT 0, nouvelles INTEGER NOT NULL DEFAULT 0, erreur TEXT);`,
];

export function ouvrir(sql, horloge = Date.now) {
  const tous = (q, ...p) => sql.exec(q, ...p).toArray();
  const db = {
    maintenant: horloge,
    tous,
    un: (q, ...p) => tous(q, ...p)[0] ?? null,
    // Nombre de lignes réellement écrites par un INSERT, UPDATE ou DELETE.
    ecrire: (q, ...p) => { sql.exec(q, ...p).toArray(); return tous('SELECT changes() AS n')[0].n; },
    inserer(table, ligne) {
      const cles = Object.keys(ligne);
      return tous(`INSERT INTO ${table}(${cles.join(',')}) VALUES(${cles.map(() => '?').join(',')}) RETURNING id`, ...cles.map((c) => ligne[c]))[0].id;
    },
    modifier(table, id, champs) {
      const cles = Object.keys(champs);
      tous(`UPDATE ${table} SET ${cles.map((c) => c + '=?').join(',')} WHERE id=?`, ...cles.map((c) => champs[c]), id);
    },
    journal(acteur, action, detail = '') {
      tous('INSERT INTO journal(acteur,action,detail,cree) VALUES(?,?,?,?)', acteur, action, String(detail).slice(0, 600), horloge());
    },
  };
  tous('CREATE TABLE IF NOT EXISTS version(n INTEGER NOT NULL)');
  let n = db.un('SELECT n FROM version')?.n;
  if (n === undefined) { tous('INSERT INTO version(n) VALUES(0)'); n = 0; }
  for (; n < MIGRATIONS.length; n++) {
    for (const ordre of MIGRATIONS[n].split(';').map((x) => x.trim()).filter(Boolean)) tous(ordre);
    tous('UPDATE version SET n=?', n + 1);
  }
  return db;
}

export const json = (texte, defaut = null) => { try { return texte ? JSON.parse(texte) : defaut; } catch { return defaut; } };
export const jourUTC = (t) => new Date(t).toISOString().slice(0, 10);
export const jourParis = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(t);
export const heureParis = (t) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(t));
