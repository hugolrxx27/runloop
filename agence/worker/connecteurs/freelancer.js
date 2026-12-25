// Connecteur officiel Freelancer.com. Reste verrouillé tant que les deux conditions ne sont pas réunies :
// 1. FREELANCER_JETON, jeton OAuth personnel, posé en secret Cloudflare ;
// 2. FREELANCER_AUTORISATION, référence de l'accord écrit de Freelancer. Leur article 33 interdit tout accès
//    automatisé, API comprise, « without our express written permission ».
const API = 'https://www.freelancer.com/api';
export const autorise = (env) => Boolean(env.FREELANCER_JETON && env.FREELANCER_AUTORISATION);

async function appel(env, chemin, options = {}) {
  if (!autorise(env)) throw new Error('Freelancer verrouillé : autorisation écrite et jeton requis');
  const r = await fetch(API + chemin, { ...options, headers: { 'freelancer-oauth-v1': env.FREELANCER_JETON, 'content-type': 'application/json' }, signal: AbortSignal.timeout(25_000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.status === 'error') throw new Error(`Freelancer : ${d.message ?? r.status}`);
  return d.result;
}

export const versMission = (p) => ({
  url: 'https://www.freelancer.com/projects/' + p.seo_url + '#' + p.id, titre: p.title, texte: [p.description ?? p.preview_description, p.jobs?.length ? 'Compétences : ' + p.jobs.map((j) => j.name).join(', ') : ''].filter(Boolean).join('\n'),
  budget_min: p.budget?.minimum ?? null, budget_max: p.budget?.maximum ?? null, devise: p.currency?.code, budget_type: p.type === 'hourly' ? 'horaire' : 'forfait', publie: p.submitdate * 1000, expire: p.bidperiod ? (p.submitdate + p.bidperiod * 86400) * 1000 : null,
});

export const freelancer = {
  nom: 'Freelancer.com', url: 'https://www.freelancer.com', mode: 'verrouille', periode: 1800_000,
  recherche: 'Prête, verrouillée', candidature: 'Prête, verrouillée',
  regle: 'Accès automatisé interdit sans accord écrit de Freelancer (conditions, article 33). En attendant : colle les annonces dans l\'app, ou demande-les à Claude, relié à ton compte par leur connecteur officiel.',
  autorise,
  async chercher(_n, env) {
    const r = await appel(env, '/projects/0.1/projects/active/?limit=50&full_description=true&job_details=true&sort_field=time_updated');
    return (r.projects ?? []).filter((p) => !p.local && !p.upgrades?.NDA).map(versMission);
  },
  async candidater(env, mission, c) {
    const moi = await appel(env, '/users/0.1/self/');
    const projet = Number(mission.url.match(/#(\d+)$/)?.[1]);
    if (!projet) throw new Error('Numéro de projet Freelancer absent');
    return appel(env, '/projects/0.1/bids/', { method: 'POST', body: JSON.stringify({ project_id: projet, bidder_id: moi.id, amount: c.prix, period: c.delai, milestone_percentage: 100, description: c.texte }) });
  },
};
