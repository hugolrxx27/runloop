// Archive ZIP sans compression, suffisante pour quelques fichiers texte.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (o) => { let c = ~0; for (const x of o) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zip(fichiers) {
  const enc = new TextEncoder(), corps = [], index = []; let pos = 0;
  const bloc = (taille, champs) => { const v = new DataView(new ArrayBuffer(taille)); for (const [o, n, l] of champs) l === 4 ? v.setUint32(o, n, true) : v.setUint16(o, n, true); return new Uint8Array(v.buffer); };
  for (const [nom, contenu] of fichiers) {
    const n = enc.encode(nom), d = enc.encode(contenu), c = crc(d);
    corps.push(bloc(30, [[0, 0x04034b50, 4], [4, 20], [6, 0x800], [12, 0x5c21], [14, c, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length]]), n, d);
    index.push(bloc(46, [[0, 0x02014b50, 4], [4, 20], [6, 20], [8, 0x800], [14, 0x5c21], [16, c, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length], [42, pos, 4]]), n);
    pos += 30 + n.length + d.length;
  }
  const t = index.reduce((s, x) => s + x.length, 0);
  return new Blob([...corps, ...index, bloc(22, [[0, 0x06054b50, 4], [8, fichiers.length], [10, fichiers.length], [12, t, 4], [16, pos, 4]])], { type: 'application/zip' });
}
export async function telechargerTout(nom, liste, adresse) {
  const l = await Promise.all(liste.map(async (f) => { const r = await fetch(adresse(f)); if (!r.ok) throw new Error('Un fichier est illisible.'); return [f.fichier, await r.text()]; }));
  const a = document.createElement('a'); a.href = URL.createObjectURL(zip(l)); a.download = nom + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
