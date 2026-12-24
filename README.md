# RUNLOOP

PWA iPhone qui génère des boucles de course à pied depuis ta position. Aucun compte, aucune clé, aucun service payant.

- `npm install && npm run dev` : développement
- `npm test` : tests, dont un contrôleur indépendant sur de vraies données OSM
- `npm run build` : site statique dans `dist/`, à servir en **https** (le GPS l'exige)

## Fonctionnement
1. `src/lib/overpass.ts` télécharge les rues autour du départ (trois serveurs, gardées 45 jours).
2. `src/lib/osm.ts` écarte les voies privées, interdites ou dangereuses et note le calme de chaque rue.
3. `src/lib/loops.ts` compare jusqu'à 240 tracés dans un Web Worker, ajuste la distance et garde trois boucles différentes.
4. `src/lib/tracker.ts` transforme les positions GPS en course : distance, pauses, trous de signal (estimés et signalés), allures, récapitulatif.

## Installer sur iPhone
Ouvrir l'adresse dans Safari › Partager › Sur l'écran d'accueil.

## Limites
- iOS coupe le GPS d'une app web quand l'écran se verrouille : l'app le garde allumé, et le mode poche affiche un écran noir qui ignore le toucher. Une coupure est estimée le long du tracé et marquée comme telle.
- Les pistes cyclables sans accès piéton explicite dans OSM sont exclues.
- La qualité dépend des données OpenStreetMap locales. Le dénivelé n'est pas pris en compte.

Données © contributeurs OpenStreetMap (ODbL), y compris `tests/fixtures`.
