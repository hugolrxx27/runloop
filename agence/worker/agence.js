// Cœur de l'agence : un objet unique, donc une seule boucle de travail et aucune double exécution.
import { DurableObject } from 'cloudflare:workers';
import { Noyau } from './noyau.js';

export class Agence extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.noyau = new Noyau({ sql: ctx.storage.sql, env, reveil: { lire: () => ctx.storage.getAlarm(), poser: (t) => ctx.storage.setAlarm(t), retirer: () => ctx.storage.deleteAlarm() }, transaction: (f) => ctx.storage.transactionSync(f), taille: () => ctx.storage.sql.databaseSize });
  }

  fetch(req) { return this.noyau.repondre(req); }
  alarm() { return this.noyau.travailler(); }
  chienDeGarde() { return this.noyau.chienDeGarde(); }
}
