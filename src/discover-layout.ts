import {titleCategory} from '../shared/title-categories.mjs';
import type {Meta} from './media';

export type Section = 'movie'|'series'|'anime'|'more';
export type DiscoverRow = {title:string;items:Meta[];key?:string;source?:string;hasMore?:boolean;section?:Section};
/** Section headings on the “All” home, and the tab each one leads to. */
export const SECTION_TITLES:Record<Section,{title:string;tab?:string}> = {movie:{title:'Movies',tab:'Movies'},series:{title:'Series',tab:'Series'},anime:{title:'Anime',tab:'Anime'},more:{title:'More to explore'}};
/** Category rows per section on “All”; the Movies and Series tabs list every one. */
export const HOME_GENRE_ROWS = 4;

const TITLES = 'org.hasimio.titles';
const KITSU = 'org.hasimio.kitsu';
const titlesKey = (type:string,id:string) => `${TITLES}:${type}:${id}`;
// Each section: its lead rows, then its category rows (favourite genres first), then its closing rows.
// A key ending in “:” matches every row that starts with it, in their own order.
const PERSONAL = ['continue','watch-later','new-this-week'];
const SECTIONS:{type:Section;lead:string[];close:string[]}[] = [
  {type:'movie',lead:['top-10','because:movie:',titlesKey('movie','popular'),titlesKey('movie','new')],close:[titlesKey('movie','gems')]},
  {type:'series',lead:['because:series:',titlesKey('series','popular'),titlesKey('series','new')],close:[titlesKey('series','romanian'),titlesKey('series','gems')]},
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
 * Each section opens with its Top 10, “Because you watched” and trending/new rows, follows with up to
 * `genreRows` category rows (the genres watched most first) and ends with hidden gems. Every row after
 * the personal ones carries its section, for the headings. Rows the layout does not know (other
 * extensions, offline picks) follow under “More to explore”; extra category rows are left to the tabs.
 */
export function discoverLayout(rows:DiscoverRow[],affinity:Map<string,number> = new Map(),genreRows = HOME_GENRE_ROWS):DiscoverRow[]{
  const placed = new Set<DiscoverRow>(), result:DiscoverRow[] = [];
  const place = (row:DiscoverRow,section?:Section) => { if (!placed.has(row)) { placed.add(row); result.push(section ? {...row,section} : row); } };
  const matching = (key:string) => rows.filter(row => key.endsWith(':') ? row.key?.startsWith(key) : row.key === key);
  PERSONAL.forEach(key => matching(key).forEach(row => place(row)));
  for (const section of SECTIONS) {
    section.lead.forEach(key => matching(key).forEach(row => place(row,section.type)));
    const score = (row:DiscoverRow) => Math.max(0,...(categoryOf(row.key)!.genres ?? []).map(genre => affinity.get(genre) ?? 0));
    rows.filter(row => categoryOf(row.key)?.type === section.type).map((row,index) => ({row,index,score:score(row)}))
      .sort((a,b) => b.score-a.score || a.index-b.index).slice(0,genreRows).forEach(entry => place(entry.row,section.type));
    section.close.forEach(key => matching(key).forEach(row => place(row,section.type)));
  }
  rows.filter(row => !categoryOf(row.key)).forEach(row => place(row,'more'));
  return result;
}

/** How many titles at the start of a row claim theirs, so later rows leave them out. */
export const REPEAT_WINDOW = 15;
/**
 * Hides titles an earlier row already showed near its start, so the same posters do not repeat
 * down the page. Only the first `window` titles of a row claim theirs; ranked rows keep every title.
 */
export function withoutRepeats<T extends {items:Meta[]}>(rows:T[],options:{keep?:(row:T)=>boolean;ignore?:(row:T)=>boolean;window?:number} = {}):T[]{
  const seen = new Set<string>(), window = options.window ?? REPEAT_WINDOW;
  return rows.map(row => {
    if (options.ignore?.(row)) return row;
    const items = options.keep?.(row) ? row.items : row.items.filter(meta => !seen.has(meta.type+':'+meta.id));
    for (const meta of items.slice(0,window)) seen.add(meta.type+':'+meta.id);
    return items === row.items ? row : {...row,items};
  });
}
