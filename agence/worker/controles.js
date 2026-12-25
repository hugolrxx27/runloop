// Contrôles mécaniques des livrables, avant la relecture par l'agent qualité.
import { parse } from 'acorn';
import { json } from './base.js';

export const extension = (f) => f.split('.').pop().toLowerCase();

// Retire l'emballage Markdown que les modèles ajoutent autour du code.
export function deballer(texte, ext) {
  const t = texte.trim();
  if (ext === 'md') return t.replace(/^```(?:markdown|md)\s*\n([\s\S]*)\n```$/i, '$1').trim();
  const bloc = t.match(/```[\w-]*\s*\n([\s\S]*?)\n?```/);
  if (bloc) return bloc[1].trim();
  if (ext === 'html') { const i = t.search(/<!doctype html/i); if (i > 0) return t.slice(i); }
  if (ext === 'svg') { const i = t.indexOf('<svg'); if (i >= 0) return t.slice(i, t.lastIndexOf('</svg>') + 6); }
  return t;
}

const syntaxe = (code, d, ou) => {
  for (const sourceType of ['module', 'script']) {
    try { parse(code, { ecmaVersion: 'latest', sourceType, allowReturnOutsideFunction: true }); return; } catch (e) { if (sourceType === 'script') d.push(`Erreur de syntaxe JavaScript ${ou} : ${e.message}`); }
  }
};

export function lignesCsv(texte) {
  const sep = (texte.split('\n')[0].match(/;/g)?.length ?? 0) > (texte.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const lignes = [[]]; let champ = '', cite = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (cite) { if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else cite = false; } else champ += c; }
    else if (c === '"') cite = true;
    else if (c === sep) { lignes.at(-1).push(champ); champ = ''; }
    else if (c === '\n') { lignes.at(-1).push(champ.replace(/\r$/, '')); champ = ''; lignes.push([]); }
    else champ += c;
  }
  lignes.at(-1).push(champ);
  return lignes.filter((l) => l.length > 1 || l[0]?.trim());
}

export function controler(fichier, c) {
  const d = [], ext = extension(fichier);
  if (!c || c.trim().length < 20) return ['Fichier vide ou presque'];
  if (/lorem ipsum|\bTODO\b|à compléter|\[(votre|your|nom|name|insert)[^\]]*\]|\.\.\. ?(reste|rest) (du|of)/i.test(c)) d.push('Contenu inachevé');
  if (/<\/?donnees>|as an ai (language )?model|en tant qu.ia\b/i.test(c)) d.push('Trace de génération visible');
  if (ext === 'html') {
    if (!/^<!doctype html/i.test(c)) d.push('Doctype absent');
    if (!/<\/html>\s*$/i.test(c)) d.push('Page coupée avant la fin');
    if (!/<meta[^>]+viewport/i.test(c)) d.push('Balise viewport absente');
    if (!/<title>[^<]{3,}/i.test(c)) d.push('Titre absent');
    if (!/<html[^>]+lang=/i.test(c)) d.push('Langue de la page absente');
    if ((c.match(/<h1[\s>]/gi) ?? []).length !== 1) d.push('La page doit avoir un seul titre h1');
    if (/<(script|img|iframe)[^>]+src=["'](https?:)?\/\/|<link[^>]+href=["'](https?:)?\/\/|@import|url\(["']?https?:/i.test(c)) d.push('Ressource externe chargée');
    if (/<img(?![^>]*\balt=)[^>]*>/i.test(c)) d.push('Image sans texte alternatif');
    for (const s of c.matchAll(/<script(?![^>]*type=["']application\/)[^>]*>([\s\S]*?)<\/script>/gi)) syntaxe(s[1], d, 'dans la page');
  }
  if (ext === 'svg') {
    if (!/^<svg[\s\S]*<\/svg>$/.test(c.trim())) d.push('SVG incomplet');
    if (!/viewBox=/.test(c)) d.push('viewBox absent');
    if (/<script|<foreignObject|\son\w+=|href=["'](?!#)/i.test(c)) d.push('Élément actif ou externe dans le SVG');
  }
  if (ext === 'js' || ext === 'gs') syntaxe(c, d, 'dans ' + fichier);
  if (ext === 'json' && json(c) === null) d.push('JSON invalide');
  if (ext === 'csv') { const l = lignesCsv(c); if (l.some((x) => x.length !== l[0].length)) d.push('Nombre de colonnes irrégulier'); }
  if (/(api[_-]?key|secret|password|mot_de_passe)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i.test(c)) d.push('Clé ou mot de passe écrit en dur');
  return d;
}
