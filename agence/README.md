# Agence

Agence freelance pilotée depuis un iPhone : recherche de missions, analyse, chiffrage, candidatures, clients, production par des agents IA, contrôle qualité, livraison et finances. Elle tourne sur les offres gratuites de Cloudflare, ordinateur et téléphone éteints.

## Fonctionnement

- `worker/index.js` : porte d'entrée (limites de requêtes, origine) et tâche planifiée toutes les 5 minutes.
- `worker/agence.js` : un Durable Object SQLite unique contient la base, la file de tâches et les réveils. Il n'y a rien à créer à la main.
- `worker/noyau.js`, `moteur.js`, `entretien.js` : boucle courte et reprenable, étapes du métier, bilans, santé, sauvegardes.
- `worker/ia.js` : couche IA indépendante du fournisseur, avec budget, cache et validation des réponses.
- `worker/connecteurs/` : un connecteur par plateforme, avec sa règle.
- `src/` : application React installable. `/studio` est la vitrine publique, `/suivi` la page personnelle de chaque client.

Une tâche qui échoue est réessayée après 1, 4, 16 puis 64 minutes, puis rangée en échec avec une alerte. Un quota épuisé reporte la tâche sans la perdre.

## Mise en ligne

Dans Cloudflare : Workers & Pages, Create, Import a repository. Nom du Worker `agence`, commande de build `npm run build`, commande de déploiement `npx wrangler deploy`. Chaque envoi sur la branche principale redéploie.

En local : `npm install`, `npm run build`, `npx wrangler dev`. L'interface seule : `npm run dev`.

## Tests

`npm test` vérifie les règles. `npm run e2e` lance l'agence dans le vrai moteur Cloudflare local avec un navigateur au format iPhone. L'IA y est une doublure, présente uniquement dans `tests/`.

## Secrets facultatifs (Settings, Variables and Secrets, type Secret)

| Nom | Rôle |
| --- | --- |
| `IA_URL`, `IA_CLE`, `IA_MODELE` | Autre fournisseur IA compatible avec le format OpenAI (adresse complète de `chat/completions`) |
| `FREELANCER_JETON`, `FREELANCER_AUTORISATION` | Ouvre le connecteur Freelancer.com, seulement avec l'accord écrit de la plateforme |

`CODE_INITIAL_SHA256` est l'empreinte du code de départ. Elle ne sert plus dès que le code est renouvelé dans Sécurité.

## Connecteurs

| Source | Recherche | Candidature |
| --- | --- | --- |
| Vitrine | Automatique | Devis automatique |
| Himalayas, Jobicy, Remotive, Remote OK, Hacker News | Automatique, par API ou flux publics | Préparée, envoyée par toi |
| Freelancer.com | Verrouillée sans accord écrit | Préparée, envoyée par toi |
| Upwork, Malt, Fiverr, ComeUp, PeoplePerHour, Guru | Annonce collée | Préparée, envoyée par toi |

## Limites

- Workers AI offre 10 000 neurones par jour à tout le compte Cloudflare. L'agence s'arrête à son plafond (7 500 par défaut) et reprend le lendemain.
- Les agents rendent des fichiers texte (HTML, SVG, CSV, Markdown, code). Le code n'est pas exécuté : il passe des contrôles mécaniques puis une relecture IA. Relis avant de livrer.
- Pas de réception de fichiers clients, ni de paiement en ligne : les paiements se saisissent à la main.
- Les sauvegardes restent dans la même base. L'export permet d'en garder une ailleurs.
- La vitrine ne s'ouvre qu'avec l'identité légale complète.
