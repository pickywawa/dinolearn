/** Repère des mots dans la voix : à quel mot commence chaque élément d'une énumération. */
const WORDS = /[\p{L}\p{N}'’-]+/gu;

/** Mots qui disent « et » dans les langues du jeu : ils séparent les éléments d'une énumération. */
const AND = /\s(?:et|and|y|e|und|i|ve|en|и|і|та|và|dan|और|aur|و|和|및|এবং|र|اور)\s/giu;

/**
 * Pour une réplique qui énumère `count` choses, le numéro du mot où commence chacune.
 * L'énumération suit le premier « : » (sinon toute la phrase) ; ses éléments sont séparés par
 * des virgules ou par « et ». Si le compte ne tombe pas juste (autre langue, autre tournure),
 * les images sont réparties régulièrement sur l'énumération.
 */
export function iconCues(text: string, count: number): number[] {
  const wordStarts = [...text.matchAll(WORDS)].map((m) => m.index ?? 0);
  const wordAt = (offset: number) => wordStarts.filter((start) => start < offset).length;
  const colon = text.search(/[:：]/);
  const from = colon >= 0 ? colon + 1 : 0;
  const list = text.slice(from);
  // Les morceaux entre deux séparateurs ; un morceau vide (« , et ») ne compte pas.
  const items: number[] = [];
  let start = 0;
  const seps = [...list.matchAll(new RegExp(`[,，、;；]|${AND.source}`, 'giu'))];
  for (const m of [...seps, null]) {
    const end = m ? m.index ?? 0 : list.length;
    if (/[\p{L}\p{N}]/u.test(list.slice(start, end))) items.push(start);
    if (m) start = (m.index ?? 0) + m[0].length;
  }
  if (items.length === count) return items.map((start) => wordAt(from + start));
  const first = wordAt(from), last = wordStarts.length;
  return Array.from({ length: count }, (_, i) => Math.round(first + ((last - first) * i) / count));
}
