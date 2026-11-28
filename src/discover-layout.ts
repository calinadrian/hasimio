import {titleCategory} from '../shared/title-categories.mjs';
import type {Meta} from './media';

export type DiscoverRow = {title:string;items:Meta[];key?:string;source?:string;hasMore?:boolean};

const TITLES = 'org.hasimio.titles';
const KITSU = 'org.hasimio.kitsu';
const titlesKey = (type:string,id:string) => `${TITLES}:${type}:${id}`;
// Each section: its lead rows, then its category rows (favourite genres first), then its closing rows.
// A key ending in “:” matches every row that starts with it, in their own order.
const PERSONAL = ['continue','new-this-week'];
const SECTIONS = [
  {type:'movie',lead:['top-10','because:movie:',titlesKey('movie','popular'),titlesKey('movie','new')],close:[titlesKey('movie','gems'),titlesKey('movie','top-rated')]},
  {type:'series',lead:['because:series:',titlesKey('series','popular'),titlesKey('series','new')],close:[titlesKey('series','romanian'),titlesKey('series','gems'),titlesKey('series','top-rated')]},
  {type:'anime',lead:[`${KITSU}:anime:`],close:[]},
];

const categoryOf = (key?:string) => {
  if (!key?.startsWith(TITLES+':')) return undefined;
  const [type,id] = key.slice(TITLES.length+1).split(':');
  return id === 'gems' ? undefined : titleCategory(type,id);
};

/** How much each genre appears in what was watched recently, for ordering category rows. */
export function genreAffinity(watched:Pick<Meta,'genres'>[]):Map<string,number>{
  const counts = new Map<string,number>();
  watched.forEach((meta,index) => {
    // The most recent titles count a little more.
    const weight = 1 + Math.max(0,10-index)/10;
    for (const genre of meta.genres ?? []) counts.set(genre,(counts.get(genre) ?? 0)+weight);
  });
  return counts;
}

/**
 * Discover's “All” home: personal rows, then a movies section, a series section and an anime section.
 * Each section opens with its Top 10, “Because you watched” and trending/new rows, follows with its
 * category rows (the genres watched most first) and ends with hidden gems and acclaimed titles.
 * Rows the layout does not know (other extensions, offline picks) follow in their own order.
 */
export function discoverLayout(rows:DiscoverRow[],affinity:Map<string,number> = new Map()):DiscoverRow[]{
  const placed = new Set<DiscoverRow>(), result:DiscoverRow[] = [];
  const place = (row?:DiscoverRow) => { if (row && !placed.has(row)) { placed.add(row); result.push(row); } };
  const matching = (key:string) => rows.filter(row => key.endsWith(':') ? row.key?.startsWith(key) : row.key === key);
  PERSONAL.forEach(key => matching(key).forEach(place));
  for (const section of SECTIONS) {
    section.lead.forEach(key => matching(key).forEach(place));
    const score = (row:DiscoverRow) => Math.max(0,...(categoryOf(row.key)!.genres ?? []).map(genre => affinity.get(genre) ?? 0));
    rows.filter(row => categoryOf(row.key)?.type === section.type).map((row,index) => ({row,index,score:score(row)}))
      .sort((a,b) => b.score-a.score || a.index-b.index).forEach(entry => place(entry.row));
    section.close.forEach(key => matching(key).forEach(place));
  }
  rows.forEach(place);
  return result;
}

/**
 * Hides titles an earlier row already showed near its start, so the same posters do not repeat
 * down the page. Only the first `window` titles of a row claim theirs; ranked rows keep every title.
 */
export function withoutRepeats<T extends {items:Meta[]}>(rows:T[],options:{keep?:(row:T)=>boolean;window?:number} = {}):T[]{
  const seen = new Set<string>(), window = options.window ?? 15;
  return rows.map(row => {
    const items = options.keep?.(row) ? row.items : row.items.filter(meta => !seen.has(meta.type+':'+meta.id));
    for (const meta of items.slice(0,window)) seen.add(meta.type+':'+meta.id);
    return items === row.items ? row : {...row,items};
  });
}
