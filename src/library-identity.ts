import type {Meta} from './media';
import {englishMeta} from './english-meta';
import {parseSeasonTitle,compactTitle} from '../shared/kitsu.mjs';

// Only title-level links. Episode numbering/offsets are deliberately excluded.
// IMDb title tt26743760 and Kitsu anime 47083, 48649, 50021 and 50896 are the
// same television adaptation (different season/cour records). Source: IMDb
// title, Kitsu's public anime records and the official broadcaster's season pages.
const verifiedTitleGroups=[
 ['series:tt26743760','series:kitsu:47083','series:kitsu:48649','series:kitsu:50021','series:kitsu:50896'],
 ['series:tt28618556','series:kitsu:48233'],
 ['series:tt13706018','series:kitsu:45398','series:kitsu:45619','series:kitsu:46873','series:kitsu:48939','series:kitsu:51175'],
];
export const mediaKey=(m:Pick<Meta,'type'|'id'>)=>m.type+':'+m.id;
export const titleKind=(m:Pick<Meta,'type'>)=>m.type==='movie'?'movie':m.type==='anime'||m.type==='series'?'series':m.type;
export const isAnimeTitle=(m:Meta)=>m.category==='anime'||m.type==='anime'||/^kitsu:\d+$/.test(m.id);
const isKitsu=(m:Meta)=>/^kitsu:\d+$/.test(m.id);
const isImdb=(m:Meta)=>/^tt\d+$/.test(m.id);
const startYear=(m:Meta)=>/^\d{4}(?!\d)/.exec(m.releaseInfo??'')?.[0]??/^\d{4}(?!\d)/.exec(m.released??'')?.[0];
const numberable=(m:Meta)=>titleKind(m)==='series'&&(!m.animeFormat||/^(TV|ONA)$/i.test(m.animeFormat));
const seasonLabel=(m:Meta)=>m.seasonLabel??parseSeasonTitle(m.name).label;
const fullTitle=(m:Meta)=>compactTitle(englishMeta(m).name);
function seriesNames(m:Meta){
  return new Set([m.seriesName,m.name,m.originalName].filter((v):v is string=>typeof v==='string'&&!!v.trim()).map(v=>compactTitle(parseSeasonTitle(v).base)).filter(v=>v.length>=4));
}
type Member={kind:string;titleId:string;parentTrakt?:number};
export type IdentitySource={members?:readonly Member[]};
type Observation={m:Meta;keys:Set<string>;name:string;year:string;kind:string};
/** Links visible titles using identity evidence, never returns a sync/episode mapping. */
export function linkDisplayIdentities(metas:readonly Meta[],sources:readonly IdentitySource[],root:(k:string)=>string,link:(a:string,b:string)=>void,manualParents:readonly string[]=[]){
  const imdbKeys=new Set(manualParents);
  for(const group of verifiedTitleGroups)imdbKeys.add(group[0]);
  for(const meta of metas){
    const type=titleKind(meta),key=mediaKey(meta);
    if(type!==meta.type&&(isKitsu(meta)||isImdb(meta)))link(key,type+':'+meta.id);
    if(isImdb(meta))imdbKeys.add(type+':'+meta.id);
    for(const alias of [...(meta.seasonIds??[]),...(meta.imdbIds??[])]){if(/^tt\d+$/.test(alias))imdbKeys.add(type+':'+alias);link(key,type+':'+alias);}
  }
  for(const ids of verifiedTitleGroups)for(const id of ids.slice(1))link(ids[0],id);
  // A list may have provided a stable parent Trakt ID alongside IMDb once,
  // then omitted IMDb on a different endpoint. Require a unique asserted ID.
  const asserted=new Map<string,Set<string>>();
  for(const source of sources)for(const member of source.members??[]){
    if(!Number.isSafeInteger(member.parentTrakt)||member.parentTrakt!<=0||!/^tt\d+$/.test(member.titleId))continue;
    const type=member.kind==='movie'?'movie':['show','season','episode'].includes(member.kind)?'series':undefined;if(!type)continue;
    const id=type+':trakt:'+type+':'+member.parentTrakt;
    let set=asserted.get(id);if(!set)asserted.set(id,set=new Set());set.add(type+':'+member.titleId);
  }
  for(const [id,keys] of asserted)if(keys.size===1){const imdb=[...keys][0];imdbKeys.add(imdb);link(id,imdb);}
  // Use exact normalized names and release years, not a fuzzy substring. Only
  // cross provider. A source may label a remake or adaptation with the same
  // title, so a group needs exactly one root on each side.
  const rows:Observation[]=[];
  const conflicts=new Set<string>(),animated=new Set<string>();
  for(const m of metas){
    if(isImdb(m)&&Array.isArray(m.genres)&&m.genres.length){
      if(m.genres.some(v=>v.toLowerCase()==='animation'))animated.add(root(mediaKey(m)));
      else if(!m.metadataPartial)conflicts.add(root(mediaKey(m)));
    }
    const kind=titleKind(m),year=startYear(m),name=fullTitle(m);
    if(!year||name.length<4||!['series','movie'].includes(kind))continue;
    if(isKitsu(m)&&kind==='series'&&(!numberable(m)||seasonLabel(m)))continue;
    if(!isKitsu(m)&&!isImdb(m))continue;
    const normalized=englishMeta(m);
    const keys=new Set([normalized.name,m.name,m.originalName].filter((v):v is string=>typeof v==='string'&&!!v.trim()).map(compactTitle).filter(k=>k.length>=4));
    rows.push({m,keys,name,year,kind});
  }
  const slots=new Map<string,{imdb:Set<string>;kitsu:Set<string>}>();
  for(const r of rows)for(const name of r.keys){
    const slotKey=r.kind+':'+r.year+':'+name;
    let slot=slots.get(slotKey);if(!slot)slots.set(slotKey,slot={imdb:new Set(),kitsu:new Set()});
    const id=root(mediaKey(r.m));(isImdb(r.m)?slot.imdb:slot.kitsu).add(id);
  }
  // Aggregate overlapping aliases before linking. Otherwise A can match B on
  // one name, and B can silently bridge to a different remake on another.
  const choices=new Map<string,Set<string>>(),reverse=new Map<string,Set<string>>();
  const distinct=(set:Set<string>)=>new Set([...set].map(root));
  for(const slot of slots.values()){
    const imdb=distinct(slot.imdb),kitsu=distinct(slot.kitsu);
    if(imdb.size!==1||kitsu.size!==1)continue;
    const i=[...imdb][0],k=[...kitsu][0];if(i===k)continue;
    let a=choices.get(i);if(!a)choices.set(i,a=new Set());a.add(k);
    let b=reverse.get(k);if(!b)reverse.set(k,b=new Set());b.add(i);
  }
  const rootImdbKeys=(k:string)=>new Set([...imdbKeys].filter(id=>root(id)===root(k)));
  for(const [i,ks] of choices){
    if(ks.size!==1||reverse.get([...ks][0])?.size!==1)continue;
    const k=[...ks][0];
    if(root(i)===root(k))continue;
    // Explicit metadata saying live action contradicts the anime match. For
    // incomplete IMDb/Trakt records, only allow distinctive, exact full-title
    // names across two known providers, with one candidate per side/year.
    const distinctName=rows.some(r=>root(mediaKey(r.m))===i&&r.name.length>=10&&englishMeta(r.m).name.trim().split(/\s+/).length>=2);
    if(conflicts.has(i)&&!animated.has(i)||!animated.has(i)&&!distinctName)continue;
    const left=rootImdbKeys(i),right=rootImdbKeys(k);
    if([...right].some(id=>!left.has(id)))continue;
    link(i,k);
  }
  // Standalone Kitsu sequel/cour records only join when their provider metadata
  // names a numbered season, and exactly one unambiguous series root exists.
  // Never group two separate unlabelled entries (remakes), films or specials.
  const bases=new Map<string,Set<string>>();
  for(const m of metas){
    if(!isKitsu(m)||!numberable(m)||seasonLabel(m)||!startYear(m))continue;
    for(const name of seriesNames(m)){let set=bases.get(name);if(!set)bases.set(name,set=new Set());set.add(root(mediaKey(m)));}
  }
  for(const m of metas){
    if(!isKitsu(m)||!numberable(m)||!seasonLabel(m)||!startYear(m))continue;
    // Unverified metadata from a provider must actually label this a numbered
    // season/cour; arbitrary subtitles are not treated as sequel evidence.
    if(!/\b(?:season|cour|part|s)\s*\d|\d+(?:st|nd|rd|th)\s+(?:season|cour|part)\b/i.test(seasonLabel(m)??''))continue;
    const candidates=new Set<string>();
    for(const name of seriesNames(m))for(const id of bases.get(name)??[])candidates.add(root(id));
    if(candidates.size!==1)continue;
    const base=[...candidates][0],current=root(mediaKey(m));if(base===current)continue;
    const baseYears=metas.filter(b=>root(mediaKey(b))===base&&isKitsu(b)&&!seasonLabel(b)).flatMap(b=>startYear(b)??[]);
    if(!baseYears.length||baseYears.some(y=>Number(y)>Number(startYear(m))))continue;
    // A conflicting, explicitly linked IMDb parent already exists.
    if(rootImdbKeys(current).size&&[...rootImdbKeys(current)].some(id=>!rootImdbKeys(base).has(id)))continue;
    link(base,current);
  }
}
