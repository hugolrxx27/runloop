// Un connecteur par plateforme. « auto » : le moteur s'en sert seul. « assiste » : l'app prépare, tu envoies. « verrouille » : attend une autorisation.
import { himalayas, jobicy, remotive, remoteok, hackernews } from './emplois.js';
import { freelancer } from './freelancer.js';

const assiste = (nom, regle, url) => ({ nom, url, mode: 'assiste', recherche: 'Colle l\'annonce dans l\'app', candidature: 'Préparée par l\'app, envoyée par toi', regle });

export const CONNECTEURS = {
  vitrine: { nom: 'Vitrine de l\'agence', mode: 'auto', recherche: 'Demandes reçues directement', candidature: 'Automatique', messages: true, regle: 'Ton propre canal : devis, discussion et livraison sans plateforme ni commission. À ouvrir dans Paramètres une fois l\'identité remplie.' },
  himalayas, jobicy, remotive, remoteok, hackernews, freelancer,
  upwork: assiste('Upwork', 'Clé API soumise à l\'accord d\'Upwork ; robots non autorisés et envoi massif de propositions interdits.', 'https://www.upwork.com/nx/find-work/'),
  malt: assiste('Malt', 'Aucune API publique connue : les clients contactent les freelances depuis leur profil.', 'https://www.malt.fr'),
  fiverr: assiste('Fiverr', 'Aucune API publique connue pour les vendeurs : les commandes arrivent sur tes offres.', 'https://www.fiverr.com'),
  comeup: assiste('ComeUp', 'Aucune API publique connue pour les vendeurs.', 'https://comeup.com'),
  peopleperhour: assiste('PeoplePerHour', 'Aucun accès automatisé confirmé pour les freelances.', 'https://www.peopleperhour.com'),
  guru: assiste('Guru', 'Aucun accès automatisé confirmé pour les freelances.', 'https://www.guru.com'),
  autre: assiste('Autre plateforme', 'Colle n\'importe quelle annonce ou n\'importe quel message de client.', null),
};
export const AUTOMATIQUES = Object.keys(CONNECTEURS).filter((c) => CONNECTEURS[c].chercher);
