import type {Meta} from './media';

// Search ranking for “Top results” and each search row. An exact name leads, unless a far more popular
// title contains the query as whole words: “star” opens with Star Wars, not a little-seen series called
// Star, while “from” still opens with From and “umbre” with Umbre (Umbrella only starts with the query).

/** An exact match keeps first place while it has at least this share of the best whole-word match's votes. */
export const EXACT_SHARE = 0.05;

const foldAcronyms = (text:string) => text.replace(/(?<!\p{L})(\p{L})(?:\.(\p{L}))+\.?(?!\p{L})/gu,match => match.replace(/\./g,''));
export const searchWords = (text:string) => foldAcronyms(text).normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’]/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const nameVariants = (text:string) => text.includes('&') ? [text,text.replace(/&/g,' and ')] : [text];

type Ranked = Pick<Meta,'name'|'originalName'|'aliases'|'votes'>;
/**
 * Exact names first (see EXACT_SHARE), then titles whose words match or start with the query words,
 * most popular first, then the rest in their original order. `matchesOnly` leaves out the rest, which
 * fuzzy sources such as Kitsu add for typos.
 */
export function rankSearch<T extends Ranked>(items:T[],query:string,{matchesOnly = false}:{matchesOnly?:boolean} = {}):T[]{
  const wanted = searchWords(query), joined = wanted.join('');
  if (!wanted.length) return items;
  const names = (meta:T) => [meta.name,meta.originalName,...(meta.aliases ?? [])].filter((name):name is string => !!name).flatMap(nameVariants).map(searchWords);
  const exact = (meta:T) => [meta.name,...(meta.aliases ?? [])].filter((name):name is string => !!name).flatMap(nameVariants).some(name => searchWords(name).join('') === joined);
  const whole = (meta:T) => names(meta).some(name => wanted.every(word => name.includes(word)));
  const start = (meta:T) => names(meta).some(name => wanted.every(word => name.some(part => part.startsWith(word))));
  const facts = items.map(meta => ({meta,exact:exact(meta),whole:whole(meta),start:start(meta),votes:meta.votes ?? 0}));
  const rival = Math.max(0,...facts.filter(f => f.whole && !f.exact).map(f => f.votes));
  const tier = (f:typeof facts[number]) => f.exact && f.votes >= rival*EXACT_SHARE ? 0 : f.exact || f.start ? 1 : 2;
  return facts.map((f,index) => ({...f,index,tier:tier(f)})).filter(f => !matchesOnly || f.tier < 2)
    .sort((a,b) => a.tier-b.tier || (a.tier < 2 ? b.votes-a.votes : 0) || a.index-b.index).map(f => f.meta);
}
