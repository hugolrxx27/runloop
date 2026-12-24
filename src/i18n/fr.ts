// Reference language. Every other language must have the same shape, or the build fails.
import type { Turn } from '../lib/loops';
import type { GpsStatus } from '../lib/gps';
const s = (n: number) => (n > 1 ? 's' : '');

export const fr = {
  code: 'fr', name: 'Français', locale: 'fr-FR', voice: 'fr-FR', decimal: ',',
  tabs: { home: 'Accueil', routes: 'Parcours', progress: 'Progrès' },
  close: 'Fermer', back: 'Retour', cancel: 'Annuler', retry: 'Réessayer', at: 'à',
  home: {
    title: 'Prêt pour ta prochaine course ?', profile: 'Profil et réglages', refresh: 'Actualiser ma position', distances: 'Distances',
    distance: 'Quelle distance veux-tu courir ?', other: 'Autre distance', more: 'Autre', use: 'Choisir cette distance', range: (a: string, b: string, u: string) => `Choisis entre ${a} et ${b} ${u}.`,
    generate: 'Générer mon parcours', start: 'Démarrer une course', last: 'Dernière sortie', lastPosition: 'Partir de ma dernière position connue',
    startTitle: 'Démarrer une course', startText: 'Choisis un parcours déjà enregistré près de toi.', startEmpty: 'Tu n’as pas encore de parcours près d’ici. Génère ta première boucle, elle se lance en un appui.',
    install: 'Installe RUNLOOP', installText: 'Dans Safari, touche Partager, puis « Sur l’écran d’accueil ».', hideInstall: 'Masquer ce conseil',
  },
  week: { title: 'Cette semaine', outings: (n: number) => `${n} sortie${s(n)}`, goal: (d: string) => `objectif ${d}`, set: 'Fixer un objectif', edit: 'Objectif de la semaine', done: 'Objectif atteint', save: 'Enregistrer', none: 'Sans objectif', less: 'Moins', moreKm: 'Plus' },
  gps: {
    searching: ['Recherche de ta position…', 'Autorise la localisation si ton téléphone te le demande.'],
    ok: ['Position détectée', ''], precise: (m: number) => `à ${m} m près`,
    rough: ['Position approximative', ''], roughText: (m: number) => `Précision de ${m} m. Active « Position exacte » dans Réglages.`,
    denied: ['Localisation non autorisée', 'Réglages › Apps › Safari › Position : « Autoriser », puis actualise.'],
    deniedApp: 'Réglages › Confidentialité et sécurité › Service de localisation › Sites Safari : « Lorsque l’app est active ».',
    deniedOther: 'Autorise la position pour RUNLOOP dans les réglages du navigateur, puis actualise.',
    unavailable: ['Position introuvable', 'Va près d’une fenêtre ou dehors, puis actualise.'],
    insecure: ['Connexion non sécurisée', 'Le GPS ne fonctionne que sur une adresse en https://.'],
  } satisfies Record<GpsStatus | 'rough', string[]> & Record<string, unknown>,
  errors: {
    network: ['Rues indisponibles', 'Le service gratuit OpenStreetMap ne répond pas. Vérifie ta connexion et réessaie dans une minute.'],
    'no-loop': ['Aucun parcours ici', 'Aucune rue ouverte aux coureurs n’a été trouvée autour de ta position. Rapproche-toi d’une route et réessaie.'],
    denied: ['Localisation non autorisée', 'RUNLOOP a besoin de ta position pour tracer une boucle depuis chez toi. Autorise-la dans Réglages, puis réessaie.'],
    unavailable: ['Position introuvable', 'Le GPS ne répond pas. Va près d’une fenêtre ou dehors, puis réessaie.'],
    insecure: ['Connexion non sécurisée', 'Le GPS ne fonctionne que sur une adresse en https://.'],
    crash: ['Le calcul a échoué', 'Réessaie, ou choisis une distance un peu plus courte.'],
  } as Record<string, string[]>,
  busy: {
    gps: ['Recherche de ta position', 'Quelques secondes suffisent.'], map: ['Lecture des rues autour de toi', 'La première fois peut prendre jusqu’à 30 secondes. Ensuite, c’est immédiat.'],
    slow: 'Le service gratuit est très demandé. Nouvel essai en cours, garde l’app ouverte.', loops: ['Comparaison des boucles', 'Rues calmes d’abord, sans repasser au même endroit.'],
  },
  toast: {
    badLink: 'Ce lien de parcours est illisible', noHistory: 'Historique indisponible en navigation privée', full: 'Mémoire du téléphone pleine : parcours non conservé', short: 'Moins de 50 m : sortie non enregistrée',
    runFull: 'Mémoire pleine : exporte cette course en GPX', noDelete: 'Suppression impossible', unfav: 'Retiré des favoris', fav: 'Ajouté à tes favoris', gpx: 'Fichier GPX enregistré', copied: 'Lien copié', noShare: 'Partage impossible sur cet appareil',
  },
  pending: { title: 'Course en cours', text: (d: string) => `L’app s’est fermée pendant ta course : ${d} sont conservés.`, save: 'Terminer et enregistrer' },
  result: { place: 'départ et arrivée à ta position', placeShared: 'départ et arrivée au point partagé', at: (p: string) => `à ${p}`, short: { again: 'Autre parcours', save: 'Enregistrer', saved: 'Enregistré', streets: 'Rues', share: 'Partager' }, pin: 'Départ et arrivée',
    options: 'Parcours proposés', option: (i: number) => `Parcours ${i}`, shared: 'Parcours partagé', made: 'Parcours généré', time: 'Durée estimée', editPace: 'modifier l’allure',
    start: 'Départ', end: 'Arrivée', type: 'Type', here: 'Ma position', sharedPoint: 'Point partagé', loop: 'Boucle', outBack: 'Aller-retour',
    off: (d: string) => `Aucun parcours d’exactement ${d} n’existe ici. Voici le plus proche.`, noLoop: 'Les rues d’ici ne forment pas de boucle à cette distance : demi-tour à mi-chemin.',
    stem: (d: string) => `Ta rue est sans issue : ${d} à refaire au retour.`, repeated: (d: string) => `Environ ${d} longent une rue déjà parcourue.`,
    go: 'Démarrer ma course', again: 'Générer un autre parcours', saved: 'Parcours enregistré', save: 'Enregistrer ce parcours', streets: 'Rues empruntées', export: 'Exporter, partager',
    pace: 'Ton allure', faster: 'Plus rapide', slower: 'Plus lent', paceFor: (t: string, d: string) => `${t} pour ${d}`,
    gpx: 'Fichier GPX', gpxText: 'Pour une montre ou une app GPS (Komoot, WorkOutDoors, OsmAnd…). Tracé exact.', google: 'Itinéraire approché : Google recalcule entre les étapes.',
    link: 'Lien du parcours', linkText: 'Il contient ton point de départ : partage-le à des proches.', shareText: (d: string) => `Une boucle de ${d}`,
  },
  map: { expand: 'Agrandir la carte', shrink: 'Réduire la carte', label: 'Carte du parcours', offline: 'Fond de carte indisponible. Le tracé reste exact.', center: 'Recentrer la carte' },
  turns: {
    start: 'Départ', straight: 'Continue tout droit', 'slight-left': 'Serre à gauche', left: 'Tourne à gauche',
    'slight-right': 'Serre à droite', right: 'Tourne à droite', uturn: 'Fais demi-tour', finish: 'Arrivée',
  } as Record<Turn, string>,
  /** The loop engine names unnamed ways in French; other languages translate them here. */
  places: {} as Record<string, string>,
  chart: { title: 'Allure', soon: 'Le graphique démarre après 100 m mesurés.', none: 'Course trop courte pour un graphique.', label: (p: string, u: string) => `Allure selon la distance, moyenne ${p} par ${u}`, hint: 'Touche la courbe pour lire une allure.', open: 'Agrandir le graphique', note: 'Allure mesurée au GPS sur les 100 derniers mètres, plus rapide en haut. En pointillés, ta moyenne. Un trou correspond à une pause ou à un signal perdu.' },
  run: { pocketShort: 'Poche',
    modes: { run: 'Course', stats: 'Statistiques', nav: 'Navigation' }, view: 'Affichage', paceNow: 'allure actuelle', paceAvg: 'allure moyenne', swap: 'Changer d’allure affichée', speed: 'Vitesse', best: 'Meilleure allure', noSplit: (u: string) => `Le premier temps s’affichera après 1 ${u}.`,
    paused: ['En pause', 'Le chrono et la distance sont arrêtés.'], denied: ['GPS refusé', 'Réglages › Confidentialité et sécurité › Service de localisation › Sites Safari.'],
    lost: ['Signal GPS perdu', 'Continue. La distance manquante sera estimée au retour du signal.'], weak: 'GPS imprécis', weakStart: 'Le chrono partira dès que le signal sera bon.', weakOn: 'La mesure reprend dès que le signal est bon.',
    wait: 'Recherche du GPS…', waitStart: 'Le chrono partira dès que tu seras localisé.', waitOn: 'Reprise du suivi.', off: 'Hors parcours', offText: (d: string) => `À ${d} du tracé violet. Rejoins-le.`,
    follow: 'Suis le tracé', noSteps: 'Pas de consignes pour un parcours reçu.', gap: (t: string, d: string) => `GPS interrompu ${t} : ${d} estimés.`,
    map: 'Voir la carte', digits: 'Voir les gros chiffres', voiceOn: 'Activer la voix', voiceOff: 'Couper la voix', pocket: 'Mode poche',
    goal: (d: string) => `Objectif ${d}`, left: 'Reste', progress: 'Progression sur le parcours', covered: (u: string) => `${u} parcourus`, clock: 'chrono', pace: 'allure', average: 'moyenne',
    noLock: 'Ne verrouille pas l’iPhone, le GPS s’arrêterait. Réglages › Luminosité et affichage › Verrouillage auto : « Jamais ».',
    resume: 'Reprendre', pause: 'Pause', finish: 'Terminer', askFinish: 'Terminer la course ?', askText: (d: string, t: string) => `${d} en ${t}. Ta sortie sera enregistrée.`, askShort: 'Moins de 50 m parcourus : cette sortie ne sera pas enregistrée.', goOn: 'Continuer',
    pocketOk: 'GPS actif. N’appuie pas sur le bouton latéral.', pocketBad: 'Écran non maintenu : règle le verrouillage auto sur « Jamais ».', unlock: 'Maintiens pour déverrouiller',
  },
  say: {
    go: 'C’est parti !', resume: 'On reprend.', pause: 'Pause.', voice: 'Voix activée', off: 'Tu as quitté le parcours. Regarde la carte.', back: 'Tu es de retour sur le parcours.',
    done: (d: string, mi: boolean) => `Boucle terminée. ${d} ${mi ? 'miles' : 'kilomètres'}. Bravo !`, ahead: (n: number, mi: boolean, turn: string) => `Dans ${n} ${mi ? 'pieds' : 'mètres'}, ${turn}`,
    split: (n: number, mi: boolean, min: number, sec: number) => `${n} ${mi ? 'mile' : 'kilomètre'}${s(n)}. Allure moyenne, ${min} minute${s(min)}${sec ? ` ${sec}` : ''}.`,
  },
  recap: {
    fresh: 'Course enregistrée', time: 'Durée', paused: (t: string) => `+ ${t} de pause`, avgPace: 'Allure moyenne', avgSpeed: 'Vitesse moyenne', best: 'Meilleure allure', over: (m: number) => `sur ${m} m`, tooShort: 'course trop courte',
    target: (d: string) => `Objectif ${d}`, done: 'Boucle finie', early: 'Arrêt avant la fin', estimated: (d: string) => `Dont ${d} estimés, signal GPS perdu (en pointillés).`, again: 'Refaire ce parcours', splits: (u: string) => `Temps par ${u}`, gpx: 'Exporter en GPX', gpxName: 'Course RUNLOOP',
  },
  library: {
    title: 'Mes parcours', all: 'Générés', fav: 'Favoris', emptyAll: 'Tes parcours générés apparaîtront ici.', emptyFav: 'Touche l’étoile d’un parcours pour le garder ici.', generate: 'Générer un parcours',
    open: (d: string) => `Voir le parcours de ${d}`, ran: (n: number) => `Couru ${n} fois`, received: 'Reçu', never: 'Pas encore couru', run: 'Relancer ce parcours', unfav: 'Retirer des favoris', addFav: 'Ajouter aux favoris', remove: 'Supprimer',
    ask: 'Supprimer ?', gone: (what: string) => `${what} : effacement définitif de ce téléphone.`, theRoute: (d: string) => `Le parcours de ${d}`, keep: 'Garder',
  },
  progress: { weeks: 'Distance par semaine', weekOf: (d: string, v: string) => `Semaine du ${d} : ${v}`, records: 'Records personnels', fastest: (d: string) => `Meilleur ${d}`, farthest: 'Plus longue distance', longest: 'Plus longue durée', noRecord: (d: string) => `À partir de ${d} mesurés d’une traite`, title: 'Mes progrès', runs: 'Mes courses', total: 'Depuis le début', count: (n: number) => `course${s(n)}`, time: 'de course', empty: 'Tes courses s’enregistrent ici toutes seules, avec leur tracé et leurs statistiques.', open: (d: string) => `Voir la course de ${d}`, theRun: (d: string) => `La course de ${d}, son tracé et ses statistiques` },
  profile: {
    title: 'Profil', language: 'Langue', units: 'Unités', km: 'Kilomètres', mi: 'Miles', pace: 'Allure pour les durées estimées', voice: 'Annonces vocales', voiceText: 'Virages, sortie de parcours et temps à chaque étape.', on: 'Activées', off: 'Coupées',
    data: 'Tes données', dataText: 'Tes parcours et tes courses restent sur ce téléphone, sans compte ni copie en ligne. Supprimer l’app les efface : exporte en GPX les courses auxquelles tu tiens.', map: 'Cartes et rues', mapText: '© Contributeurs OpenStreetMap. Une carte peut contenir des erreurs : reste attentif sur la route.', version: (v: string) => `RUNLOOP ${v}`,
  },
};
export type Dict = typeof fr;
