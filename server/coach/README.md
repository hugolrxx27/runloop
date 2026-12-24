# Serveur du coach RUNLOOP

Petit serveur Cloudflare qui relie le chat de l'app à une IA (Workers AI).

- **0 €** avec l'offre gratuite : 10 000 « neurons » par jour. Au-delà, les demandes échouent jusqu'au lendemain (minuit UTC), sans facturation. Ne pas activer l'offre « Workers Paid ».
- **Aucune clé secrète** : l'accès à l'IA passe par le compte Cloudflare, rien n'est écrit dans l'app.
- **Rien n'est conservé** : le serveur ne stocke et ne journalise aucun message.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/hugolrxx27/runloop/tree/main/server/coach)

Une fois le serveur en ligne, son adresse (`https://runloop-coach.….workers.dev`) se met dans la variable `COACH_URL` du dépôt GitHub (Settings › Secrets and variables › Actions › Variables), puis on relance la publication.
