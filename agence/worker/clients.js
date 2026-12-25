// Relation client. L'IA comprend et rédige ; le code décide des prix, et transmet tout ce qui engage.
import { z } from 'zod';
import { donnees } from './ia.js';
import { LANGUES, prixLocal, verifierTexte } from './redaction.js';

export const INTENTIONS = ['question', 'precision', 'negociation', 'acceptation', 'avancement', 'modification', 'refus', 'remboursement', 'litige', 'perimetre', 'autre'];
// Toujours soumis au responsable.
export const SENSIBLES = ['remboursement', 'litige', 'perimetre', 'autre'];

export const schemaMessage = z.object({
  intention: z.enum(INTENTIONS),
  prix_demande: z.number().positive().nullable().describe('Prix total demandé par le client, s\'il en écrit un'),
  reponse: z.string().trim().min(10).max(1500).describe('Réponse proposée au client'),
  certain: z.boolean().describe('Faux si la réponse demande une information que tu n\'as pas'),
});

export const systemeMessage = (ctx) => `Tu réponds aux clients d'une agence, dans leur langue (${LANGUES[ctx.langue] ?? ctx.langue}), brièvement et avec naturel.
Situation : ${ctx.situation}
- Classe le dernier message du client. perimetre : il ajoute un travail non prévu. modification : il corrige un livrable reçu. autre : demande inhabituelle, juridique, ou qui engage l'agence.
- N'annonce aucun prix, aucune remise, aucune date et aucun résultat qui ne figure pas dans la situation.
- Si le client demande s'il parle à une machine, réponds franchement que c'est un assistant IA supervisé par un responsable.
- Si tu ne sais pas, dis que le responsable va répondre et mets certain à faux.`;

export const contenuMessage = (historique) => donnees(historique.map((m) => `${m.auteur === 'client' ? 'CLIENT' : 'AGENCE'} : ${m.texte}`).join('\n\n').slice(-6000), 6000);

// Négociation : une concession, puis le plancher. Jamais dessous.
export function negocier({ prix, plancher, demande, tours }) {
  if (demande && demande >= prix) return { accord: true, prix };
  if (demande && demande >= plancher) return { accord: true, prix: Math.round(demande) };
  if (tours === 0) return { accord: false, prix: Math.max(plancher, Math.round((prix + plancher) / 2)) };
  return { accord: false, prix: plancher, final: true };
}

const TEXTES = {
  fr: { relance: "Bonjour, je reviens vers vous au sujet de votre devis. Il reste valable ; si un point vous fait hésiter, dites-le moi ici. Sans réponse de votre part, je ne vous relancerai pas.", accord: (p) => `C'est d'accord pour ${p}. Vous pouvez valider le devis à ce prix sur cette page, et le travail démarre aussitôt.`, contre: (p) => `Merci pour votre proposition. Pour ce périmètre et ce niveau de soin, je peux descendre à ${p}. Si votre budget est plus serré, nous pouvons aussi retirer une partie du travail.`, final: (p) => `${p} est notre dernier prix pour ce périmètre. Si c'est au-dessus de votre budget, dites-moi ce que nous pouvons retirer et je refais le devis.`, transmis: 'Merci pour votre message. Je le transmets au responsable de l\'agence, qui vous répondra ici personnellement.', livre: 'Votre livraison est prête. Les fichiers sont disponibles sur cette page. Relisez-les et dites-moi ici si quelque chose doit être ajusté.', modif: 'C\'est noté. Je reprends les fichiers concernés et je vous préviens ici dès que la nouvelle version est prête.', debut: 'Merci, votre commande est enregistrée. Le travail commence ; vous serez prévenu ici de chaque étape.' },
  en: { relance: "Hello, just checking in about your quote. It is still valid; if something is holding you back, tell me here. I will not follow up again if I do not hear from you.", accord: (p) => `${p} works for us. You can approve the quote at that price on this page and work starts right away.`, contre: (p) => `Thanks for the offer. For this scope and level of care, I can go down to ${p}. If your budget is tighter, we can also trim part of the work.`, final: (p) => `${p} is our final price for this scope. If that's above your budget, tell me what we can remove and I'll redo the quote.`, transmis: 'Thanks for your message. I am passing it to the agency owner, who will reply to you here personally.', livre: 'Your delivery is ready. The files are available on this page. Please review them and tell me here if anything needs adjusting.', modif: 'Noted. I am revising the files concerned and will let you know here when the new version is ready.', debut: 'Thank you, your order is confirmed. Work is starting and you will get updates here.' },
  de: { relance: "Guten Tag, ich melde mich noch einmal zu Ihrem Angebot. Es gilt weiterhin; wenn etwas unklar ist, sagen Sie es mir hier. Ohne Antwort frage ich nicht erneut nach.", accord: (p) => `${p} ist für uns in Ordnung. Sie können das Angebot zu diesem Preis auf dieser Seite bestätigen, dann beginnen wir sofort.`, contre: (p) => `Danke für Ihren Vorschlag. Für diesen Umfang kann ich auf ${p} heruntergehen. Bei knapperem Budget können wir auch einen Teil der Arbeit streichen.`, final: (p) => `${p} ist unser letzter Preis für diesen Umfang. Falls das über Ihrem Budget liegt, sagen Sie mir, was wir weglassen können.`, transmis: 'Danke für Ihre Nachricht. Ich leite sie an die Agenturleitung weiter, die Ihnen hier persönlich antwortet.', livre: 'Ihre Lieferung ist fertig. Die Dateien stehen auf dieser Seite bereit. Bitte prüfen Sie sie und sagen Sie mir hier, was angepasst werden soll.', modif: 'Notiert. Ich überarbeite die betroffenen Dateien und melde mich hier, sobald die neue Version bereit ist.', debut: 'Danke, Ihr Auftrag ist bestätigt. Die Arbeit beginnt, Sie werden hier informiert.' },
  es: { relance: "Hola, le escribo de nuevo sobre su presupuesto. Sigue siendo válido; si tiene alguna duda, dígamelo aquí. Si no recibo respuesta, no volveré a insistir.", accord: (p) => `De acuerdo con ${p}. Puede aprobar el presupuesto a ese precio en esta página y empezamos enseguida.`, contre: (p) => `Gracias por su propuesta. Para este alcance puedo bajar a ${p}. Si su presupuesto es más ajustado, también podemos quitar una parte del trabajo.`, final: (p) => `${p} es nuestro precio final para este alcance. Si supera su presupuesto, dígame qué podemos quitar.`, transmis: 'Gracias por su mensaje. Lo transmito al responsable de la agencia, que le responderá aquí personalmente.', livre: 'Su entrega está lista. Los archivos están disponibles en esta página. Revíselos y dígame aquí si hay algo que ajustar.', modif: 'Anotado. Reviso los archivos y le aviso aquí cuando la nueva versión esté lista.', debut: 'Gracias, su pedido está confirmado. El trabajo empieza y le informaremos aquí.' },
  it: { relance: "Buongiorno, torno sul suo preventivo. È ancora valido; se qualcosa la fa esitare, me lo dica qui. Senza risposta non la contatterò di nuovo.", accord: (p) => `Va bene ${p}. Può approvare il preventivo a questo prezzo in questa pagina e iniziamo subito.`, contre: (p) => `Grazie per la proposta. Per questo lavoro posso scendere a ${p}. Se il budget è più stretto, possiamo anche togliere una parte.`, final: (p) => `${p} è il nostro prezzo finale per questo lavoro. Se supera il suo budget, mi dica cosa possiamo togliere.`, transmis: 'Grazie per il messaggio. Lo inoltro al responsabile dell\'agenzia, che le risponderà qui personalmente.', livre: 'La consegna è pronta. I file sono disponibili in questa pagina. Li controlli e mi dica qui se c\'è qualcosa da modificare.', modif: 'Ricevuto. Rivedo i file e la avviso qui quando la nuova versione è pronta.', debut: 'Grazie, il suo ordine è confermato. Il lavoro inizia e la aggiorneremo qui.' },
  pt: { relance: "Olá, volto a contactá-lo sobre o seu orçamento. Continua válido; se tiver alguma dúvida, diga-me aqui. Sem resposta, não voltarei a insistir.", accord: (p) => `${p} está bem para nós. Pode aprovar o orçamento a esse preço nesta página e começamos de imediato.`, contre: (p) => `Obrigado pela proposta. Para este âmbito posso baixar para ${p}. Se o orçamento for mais apertado, também podemos retirar uma parte do trabalho.`, final: (p) => `${p} é o nosso preço final para este âmbito. Se estiver acima do seu orçamento, diga-me o que podemos retirar.`, transmis: 'Obrigado pela mensagem. Vou transmiti-la ao responsável da agência, que lhe responderá aqui pessoalmente.', livre: 'A sua entrega está pronta. Os ficheiros estão disponíveis nesta página. Reveja-os e diga-me aqui se algo deve ser ajustado.', modif: 'Registado. Vou rever os ficheiros e aviso aqui quando a nova versão estiver pronta.', debut: 'Obrigado, a sua encomenda está confirmada. O trabalho começa e será informado aqui.' },
};
export const phrases = (langue) => TEXTES[langue] ?? TEXTES.en;

export function phraseNegociation(n, langue, devise) {
  const t = phrases(langue), p = prixLocal(n.prix, devise, langue);
  return n.accord ? t.accord(p) : n.final ? t.final(p) : t.contre(p);
}

export const reponseSure = (texte, ctx) => verifierTexte(texte, { langue: ctx.langue, prix: ctx.prix, exigePrix: false });
