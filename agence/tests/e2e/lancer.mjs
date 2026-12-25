// Essai de bout en bout dans le vrai moteur Cloudflare (workerd), avec un navigateur au format iPhone.
// L'IA est une doublure locale : elle n'existe que pour ce test. Usage : npm run e2e [-- dossier-de-captures]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { CODE, repondreIa } from '../outils.js';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const debut = Date.now(), captures = process.argv[2], etat = mkdtempSync(join(tmpdir(), 'agence-')), PORT = 8791, IA = 8792, BASE = `http://127.0.0.1:${PORT}`;
if (captures) mkdirSync(captures, { recursive: true });

let panne = false;
const ia = createServer((q, r) => { let c = ''; q.on('data', (x) => { c += x; }); q.on('end', () => {
  if (panne) { r.writeHead(500).end(); return; }
  try { const { messages: [s, u] } = JSON.parse(c), x = repondreIa(s.content, u.content); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: typeof x === 'string' ? x : JSON.stringify(x) }, finish_reason: 'stop' }], usage: { prompt_tokens: 900, completion_tokens: 400 } })); } catch (e) { console.error('Doublure IA :', e.message); r.writeHead(500).end(); }
}); }).listen(IA);

const racine = resolve(import.meta.dirname, '../..'), config = join(racine, '.wrangler', 'e2e.json');
mkdirSync(join(racine, '.wrangler'), { recursive: true });
writeFileSync(config, JSON.stringify({ name: 'agence-e2e', main: join(racine, 'worker/index.js'), compatibility_date: '2026-12-01', assets: { directory: join(racine, 'dist'), binding: 'ASSETS', not_found_handling: 'single-page-application', run_worker_first: ['/api/*'] }, durable_objects: { bindings: [{ name: 'AGENCE', class_name: 'Agence' }] }, migrations: [{ tag: 'v1', new_sqlite_classes: ['Agence'] }], triggers: { crons: ['*/5 * * * *'] }, vars: { IA_URL: `http://127.0.0.1:${IA}`, CODE_INITIAL_SHA256: createHash('sha256').update(CODE.replace(/-/g, '')).digest('hex') } }));

let serveur, sortie = '';
async function demarrer() {
  serveur = spawn(process.execPath, [join(racine, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '-c', config, '--port', PORT, '--persist-to', etat, '--test-scheduled', '--show-interactive-dev-session=false'], { cwd: racine, detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  serveur.stdout.on('data', (d) => { sortie += d; }); serveur.stderr.on('data', (d) => { sortie += d; });
  await jusqua('démarrage du serveur', async () => (await fetch(BASE + '/api/public/vitrine')).ok, 60000);
}
const arreter = () => new Promise((f) => { if (!serveur || serveur.exitCode !== null) return f(); serveur.once('exit', f); process.kill(-serveur.pid, 'SIGTERM'); return undefined; });
async function jusqua(nom, f, duree = 25000) { const fin = Date.now() + duree; let e; while (Date.now() < fin) { try { const r = await f(); if (r) return r; } catch (x) { e = x; } await new Promise((r) => setTimeout(r, 400)); } throw new Error(`Délai dépassé : ${nom} ${e?.message ?? ''}`); }

let navigateur, echec = null, n = 0;
const ok = (t) => console.log(`✓ ${t} (${Math.round((Date.now() - debut) / 1000)} s)`);
try {
  await demarrer();
  navigateur = await chromium.launch();
  const ctx = await navigateur.newContext({ ...devices['iPhone 15'], defaultBrowserType: undefined, locale: 'fr-FR' });
  const p = await ctx.newPage(), erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/status of 4/.test(m.text()) && erreurs.push(m.text()));
  const photo = async (nom) => { const large = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(large <= 0, `${nom} déborde de ${large}px`); if (captures) { await p.waitForTimeout(350); await p.screenshot({ path: join(captures, `${String(++n).padStart(2, '0')}-${nom}.png`), fullPage: true }); } };
  const api = (c, corps) => p.evaluate(async ([u, b]) => { const r = await fetch('/api' + u, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : {}); return { s: r.status, d: await r.json().catch(() => null) }; }, [c, corps]);
  const va = async (c) => { await p.goto(BASE + c); await p.waitForSelector('main, .seuil'); };

  await va('/'); await p.getByLabel('Code d\'accès').fill('MAUVAIS'); await p.getByRole('button', { name: 'Se connecter' }).click(); await p.locator('.annonce .erreur').waitFor(); await photo('connexion');
  assert.equal((await api('/opportunites')).s, 401);
  await p.getByLabel('Code d\'accès').fill(CODE); await p.getByRole('button', { name: 'Se connecter' }).click(); await p.getByRole('heading', { name: 'Agence', exact: true }).waitFor(); ok('connexion refusée puis acceptée');
  await api('/reglages', { sourcesCoupees: ['himalayas', 'jobicy', 'remotive', 'remoteok', 'hackernews'] });

  // Panne de l'IA : la tâche est gardée. Son nouvel essai, une minute plus tard, est vérifié à la fin.
  panne = true; const pa = (await api('/opportunites/importer', { texte: 'Annonce reçue pendant une panne : créer une page web pour un club de lecture, budget 150 €.', source: 'guru' })).d;
  await jusqua('échec IA puis nouvel essai planifié', async () => (await api('/securite')).d.taches.find((x) => x.erreur && x.etat === 'attente')); panne = false; ok('une panne IA garde la tâche et reporte l\'essai');

  // Mission fictive de bout en bout, sans autre intervention que l'accord de livraison.
  await va('/parametres'); await photo('parametres'); await p.getByRole('button', { name: 'Lancer la démonstration' }).click();
  const k = await jusqua('production de la mission fictive', async () => (await api('/commandes')).d.find((x) => x.fictif && ['a_livrer', 'livree'].includes(x.etat)), 30000); ok('mission fictive analysée, chiffrée, produite et contrôlée');
  await va('/commandes/' + k.id); await p.getByRole('button', { name: 'Aperçu' }).first().click(); await p.frameLocator('iframe').first().getByRole('heading', { name: 'Cours du samedi' }).waitFor(); await photo('commande');
  if (k.etat === 'a_livrer') await p.getByRole('button', { name: 'Livrer', exact: true }).click();
  await jusqua('livraison', async () => ['livree', 'terminee'].includes((await api('/commandes/' + k.id)).d.etat)); ok('livraison après accord');
  const t = (await api('/etat')).d.total; assert.deepEqual([t.gagnees, t.signe ?? 0, t.encaisse, t.envoyees], [0, 0, 0, 0]); ok('la mission fictive ne compte dans aucun chiffre réel');

  // Annonce collée, candidature relue, envoyée à la main puis gagnée.
  await va('/opportunites/importer'); await p.getByLabel('Annonce complète').fill('Atelier de poterie cherche une page web\nIl me faut une page de présentation avec mes cours du samedi et mes tarifs. Budget 100 à 200 €.'); await p.getByRole('button', { name: 'Analyser' }).click();
  const c = await jusqua('candidature', async () => (await api('/candidatures')).d.find((x) => x.source === 'freelancer' && x.etat === 'prete')); await photo('mission');
  await va('/candidatures/' + c.id); await photo('candidature'); await p.getByRole('button', { name: 'Je l\'ai envoyée' }).click(); await p.getByRole('button', { name: 'Commande gagnée' }).click(); await p.locator('dialog').getByRole('button', { name: 'Créer la commande' }).click();
  await p.waitForURL(/commandes\/\d+/); const kr = p.url().split('/').pop(); await p.getByText('Prix convenu').waitFor(); await photo('commande-reelle'); ok('annonce importée, candidature envoyée, commande créée');
  let f = (await api('/finances')).d; assert.ok(f.signe > 0 && f.encaisse === 0); ok('signé et encaissé restent distincts');
  await jusqua('production réelle', async () => (await api('/commandes/' + kr)).d.etat === 'a_livrer');

  // Vitrine : fermée sans identité, puis demande, devis validé et message du client.
  await va('/studio'); await p.getByText('ne prend pas de demande').waitFor(); assert.ok((await api('/reglages', { vitrine: true })).s >= 400);
  assert.equal((await api('/reglages', { vitrine: true, nomAgence: 'Atelier Test', presentation: 'Sites, textes et données.', responsable: 'Test', siret: '000', adresse: 'Test', email: 'test@example.com' })).s, 200);
  const visiteur = await (await navigateur.newContext({ ...devices['iPhone 15'], defaultBrowserType: undefined, locale: 'fr-FR' })).newPage(); await visiteur.goto(BASE + '/studio');
  await visiteur.getByLabel('Votre besoin').fill('Je voudrais une page de présentation pour mon atelier, avec les cours du samedi et les tarifs.'); await visiteur.getByLabel('Votre nom').fill('Client Essai'); await visiteur.getByLabel('Votre e-mail').fill('client@example.com'); await visiteur.getByRole('checkbox').check(); if (captures) await visiteur.screenshot({ path: join(captures, 'vitrine.png'), fullPage: true });
  await visiteur.getByRole('button', { name: 'Demander un devis' }).click(); await visiteur.getByRole('button', { name: 'Valider le devis' }).waitFor({ timeout: 45000 }); if (captures) await visiteur.screenshot({ path: join(captures, 'suivi.png'), fullPage: true });
  await visiteur.getByRole('button', { name: 'Valider le devis' }).click(); await visiteur.getByText('Devis validé').waitFor(); await visiteur.getByText('Merci, votre commande').waitFor(); ok('vitrine : demande, devis automatique, validation');
  await visiteur.getByLabel('Écrire un message').fill('La page sera-t-elle lisible sur téléphone ?'); await visiteur.getByRole('button', { name: 'Envoyer' }).click(); await visiteur.getByText('Oui, la page est lisible').waitFor({ timeout: 45000 }); ok('réponse automatique au client');
  const kv = await jusqua('commande de la vitrine', async () => (await api('/commandes')).d.find((x) => x.client === 'Client Essai' && x.etat === 'a_livrer')); await api(`/commandes/${kv.id}/livrer`, {}); await visiteur.getByText('Vos fichiers').waitFor({ timeout: 30000 }); ok('fichiers livrés sur la page du client');

  // Arrêt d'urgence, redémarrage du serveur, reprise des tâches.
  await va('/'); await photo('dashboard'); await p.getByRole('button', { name: 'Arrêt d\'urgence' }).click(); await p.locator('dialog').getByRole('button', { name: 'Arrêter' }).click(); await p.locator('.coeur h2', { hasText: 'Arrêt d\'urgence' }).waitFor(); await photo('arret');
  const i = (await api('/opportunites/importer', { texte: 'Autre annonce : refonte complète d\'une page web pour une association de quartier, budget 150 €.', source: 'malt' })).d;
  await new Promise((r) => setTimeout(r, 4000)); assert.equal((await api('/opportunites/' + i.id)).d.etat, 'nouvelle'); ok('rien ne tourne pendant l\'arrêt');
  await arreter(); await demarrer(); assert.equal((await api('/etat')).d.mode, 'arret'); assert.ok((await api('/etat')).d.taches.attente > 0); ok('arrêt et tâches conservés après redémarrage');
  assert.ok((await api('/controle', { action: 'reprendre' })).s >= 400); await p.reload(); await p.getByRole('button', { name: 'Reprendre' }).click(); await p.locator('dialog').getByLabel('Code d\'accès').fill(CODE); await p.locator('dialog').getByRole('button', { name: 'Reprendre' }).click(); await p.getByRole('button', { name: 'Pause' }).waitFor(); ok('reprise avec le code');
  await jusqua('reprise de la tâche suspendue', async () => (await api('/opportunites/' + i.id)).d.etat === 'retenue'); ok('la tâche suspendue aboutit après la reprise');
  assert.equal((await fetch(BASE + '/__scheduled?cron=*/5+*+*+*+*')).status, 200); ok('chien de garde planifié');

  await p.goto(BASE + '/'); await p.getByLabel('Ordre en langage naturel').fill('Fais le bilan de la journée'); await p.keyboard.press('Enter'); await p.locator('.reponse').waitFor(); await photo('ordre');
  await api('/finances', { type: 'encaisse', montant: 120, commande: Number(kr), note: '' }); f = (await api('/finances')).d; assert.equal(f.encaisse, 120); await api('/sauvegardes', {});
  for (const x of ['opportunites', 'candidatures', 'clients', 'conversations', 'commandes', 'production', 'livraisons', 'agents', 'finances', 'statistiques', 'securite', 'plus', 'alertes']) { await va('/' + x); await p.waitForTimeout(captures ? 500 : 250); assert.equal(await p.locator('main > .bandeau.rouge').count(), 0, x); await photo('page-' + x); }
  const cl = (await api('/clients')).d.find((x) => x.nom === 'Client Essai'); await va('/clients/' + cl.id); await p.getByRole('heading', { name: 'Conversation', exact: true }).waitFor(); await photo('client'); ok('les 13 pages s\'affichent sans débordement');
  await jusqua('reprise après la panne', async () => (await api('/opportunites/' + pa.id)).d.etat === 'retenue', 40000); ok('la tâche en panne aboutit seule');
  await api('/commande-texte', { texte: 'Mets les candidatures en pause' }); assert.equal((await api('/etat')).d.mode, 'pause'); ok('ordres en langage naturel');
  const m = await (await fetch(BASE + '/manifest.webmanifest')).json(); assert.equal(m.display, 'standalone'); await p.evaluate(() => navigator.serviceWorker.ready); ok('PWA installable');
  assert.deepEqual(erreurs, []); ok('aucune erreur dans le navigateur');
} catch (e) { echec = e; console.error('✗', e.stack); console.error(sortie.split('\n').filter((l) => !/(GET|POST) .* 200 OK/.test(l)).slice(-25).join('\n')); } finally { await navigateur?.close(); await arreter(); ia.close(); rmSync(etat, { recursive: true, force: true }); }
process.exit(echec ? 1 : 0);
