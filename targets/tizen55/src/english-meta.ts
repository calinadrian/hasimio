import type {Meta} from './media';
import {parseSeasonTitle,compactTitle} from '../shared/kitsu.mjs';
import {englishTitle,knownEnglishName} from '../shared/english-titles.mjs';

// Keep IDs, source aliases and original titles available for matching streams,
// searching the library, and resuming an existing episode.
export function englishMeta(meta:Meta):Meta{
  if(!meta||typeof meta.name!=='string')return meta;
  const anime=meta.category==='anime'||meta.type==='anime'||meta.id?.startsWith('kitsu:');
  const base=anime?parseSeasonTitle(meta.name):undefined;
  const translated=base&&knownEnglishName(base.base);
  const name=englishTitle(meta)??knownEnglishName(meta.name)??(translated?translated+meta.name.slice(base!.base.length):meta.name);
  const seriesName=anime&&meta.seriesName?(knownEnglishName(meta.seriesName)??(name!==meta.name?parseSeasonTitle(name).base:meta.seriesName)):meta.seriesName;
  if(name===meta.name&&seriesName===meta.seriesName)return meta;
  const aliases=new Set([...(Array.isArray(meta.aliases)?meta.aliases:[]),meta.name]);
  aliases.delete(name);
  return {...meta,name,originalName:meta.originalName||meta.name,aliases:[...aliases],
    ...(seriesName?{seriesName,seriesKeys:[...new Set([...(meta.seriesKeys??[]),compactTitle(seriesName)])]}:{})};
}
export function matchesTitle(meta:Meta,query:string){
  const needle=query.trim().toLocaleLowerCase();
  return !needle||[meta.name,meta.originalName,...(meta.aliases??[])].some(name=>typeof name==='string'&&name.toLocaleLowerCase().includes(needle));
}
