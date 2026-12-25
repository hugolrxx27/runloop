// Sources publiques dont les conditions autorisent la lecture automatique, avec lien et mention de la source.
export const nettoyer = (html, max = 7000) => String(html ?? '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<li[^>]*>/gi, '\n- ').replace(/<(br|\/p|\/div|\/h\d|\/ul|p)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => point(parseInt(n, 16), m)).replace(/&#(\d+);/g, (m, n) => point(Number(n), m)).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, max);
const point = (n, m) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m);

async function lire(url) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'agence-freelance/1.0' }, signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} répond ${r.status}`);
  return r.json();
}
const montant = (n) => (Number(n) > 0 ? Number(n) : null);
const periode = (p) => (/hour/i.test(p ?? '') ? 'horaire' : /year|annu/i.test(p ?? '') ? 'annuel' : /month/i.test(p ?? '') ? 'mensuel' : null);
const HEURE = 3600_000;

// Limite chaque passage pour ne pas noyer l'analyse sous des postes hors de portée.
const METIERS = /developer|web develop|engineer|\bweb|front|back.?end|full.?stack|wordpress|shopify|webflow|\bapp|software|script|automat|\bapi\b|\bai\b|bot\b|design|logo|graphic|\bui\b|\bux\b|seo|writ|copy|content|editor|translat|locali[sz]|excel|sheet|spreadsheet|data|analy|presentation|powerpoint|document|virtual assistant|marketing|research|qa\b|test/i;

export const himalayas = {
  nom: 'Himalayas', url: 'https://himalayas.app', mode: 'auto', periode: 4 * HEURE, recherche: 'Automatique, toutes les 4 h', candidature: 'Préparée par l\'app, envoyée par toi',
  regle: 'API publique : lien vers l\'annonce et mention de la source obligatoires.',
  async chercher(n) {
    const themes = ['freelance web developer', 'wordpress', 'content writer', 'translator', 'automation', 'landing page', 'data entry excel', 'graphic designer'];
    // Deux thèmes par passage, à tour de rôle.
    const vus = [];
    for (const q of [themes[(n * 2) % themes.length], themes[(n * 2 + 1) % themes.length]]) {
      const d = await lire('https://himalayas.app/jobs/api/search?employment_type=Contractor&sort=recent&q=' + encodeURIComponent(q));
      vus.push(...(d.jobs ?? []));
    }
    return vus.map((j) => ({ url: j.applicationLink || j.guid, titre: j.title, client: j.companyName, lieu: (j.locationRestrictions ?? []).join(', '), texte: nettoyer(j.description), budget_min: montant(j.minSalary), budget_max: montant(j.maxSalary), devise: j.currency, budget_type: montant(j.maxSalary ?? j.salaryMax) ? periode(j.salaryPeriod) : null, publie: j.pubDate * 1000 || null, expire: j.expiryDate * 1000 || null }));
  },
};

export const jobicy = {
  nom: 'Jobicy', url: 'https://jobicy.com', mode: 'auto', periode: 6 * HEURE, recherche: 'Automatique, toutes les 6 h', candidature: 'Préparée par l\'app, envoyée par toi',
  regle: 'API publique : Jobicy crédité, candidature sur le lien d\'origine.',
  async chercher() {
    const d = await lire('https://jobicy.com/api/jobs?count=100');
    return (d.jobs ?? []).filter((j) => /contract|freelance/i.test(String(j.jobType)) && METIERS.test(j.jobTitle)).map((j) => ({ url: j.url, titre: nettoyer(j.jobTitle, 200), client: j.companyName, lieu: j.jobGeo, texte: nettoyer(j.jobDescription), budget_min: montant(j.salaryMin), budget_max: montant(j.salaryMax), devise: j.salaryCurrency, budget_type: montant(j.maxSalary ?? j.salaryMax) ? periode(j.salaryPeriod) : null, publie: Date.parse(j.pubDate) || null, expire: Date.parse(j.expiryDate) || null }));
  },
};

export const remotive = {
  nom: 'Remotive', url: 'https://remotive.com', mode: 'auto', periode: 8 * HEURE, recherche: 'Automatique, 3 fois par jour (4 au plus)', candidature: 'Préparée par l\'app, envoyée par toi',
  regle: 'API publique : lien et mention de Remotive obligatoires, 4 lectures par jour au plus.',
  async chercher() {
    const d = await lire('https://remotive.com/api/remote-jobs');
    return (d.jobs ?? []).filter((j) => /freelance|contract/i.test(j.job_type ?? '') && METIERS.test(j.title)).map((j) => ({ url: j.url, titre: j.title, client: j.company_name, lieu: j.candidate_required_location, texte: [j.salary && `Rémunération : ${j.salary}`, nettoyer(j.description)].filter(Boolean).join('\n'), publie: Date.parse(j.publication_date + 'Z') || null }));
  },
};

export const remoteok = {
  nom: 'Remote OK', url: 'https://remoteok.com', mode: 'auto', periode: 6 * HEURE, recherche: 'Automatique, toutes les 6 h', candidature: 'Préparée par l\'app, envoyée par toi',
  regle: 'API publique : lien direct et mention de Remote OK obligatoires.',
  async chercher() {
    const d = await lire('https://remoteok.com/api');
    return d.filter((j) => j.position && METIERS.test(j.position) && /freelanc|independent contractor|project.based|\bcontract (role|position|basis|work)|\(contract\)/i.test(j.position + ' ' + (j.tags ?? []).join(' ') + ' ' + String(j.description).slice(0, 1500))).map((j) => ({ url: j.url, titre: nettoyer(j.position, 200), client: j.company, lieu: j.location, texte: nettoyer(j.description), budget_min: montant(j.salary_min), budget_max: montant(j.salary_max), devise: 'USD', budget_type: montant(j.salary_max) ? 'annuel' : null, publie: j.epoch * 1000 || null }));
  },
};

export const hackernews = {
  nom: 'Hacker News', url: 'https://news.ycombinator.com', mode: 'auto', periode: 6 * HEURE, recherche: 'Automatique : fil mensuel « Seeking freelancer »', candidature: 'Préparée par l\'app, envoyée par toi',
  regle: 'API publique de recherche. Seuls les messages « SEEKING FREELANCER » sont lus ; la réponse part de ton adresse.',
  async chercher() {
    const fils = await lire('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&query=' + encodeURIComponent('Seeking freelancer') + '&hitsPerPage=1');
    const fil = fils.hits?.[0];
    if (!fil) return [];
    const d = await lire(`https://hn.algolia.com/api/v1/search?tags=comment,story_${fil.objectID}&hitsPerPage=200`);
    return (d.hits ?? []).filter((c) => String(c.parent_id) === fil.objectID && /^\W*seeking freelancer/i.test(nettoyer(c.comment_text, 200))).map((c) => {
      const texte = nettoyer(c.comment_text);
      return { url: 'https://news.ycombinator.com/item?id=' + c.objectID, titre: texte.split('\n')[0].replace(/^\W*seeking freelancers?\W*/i, '').slice(0, 140) || 'Mission proposée sur Hacker News', client: c.author, texte, publie: c.created_at_i * 1000 };
    });
  },
};
