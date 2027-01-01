import type {Stream} from './media';
import {currentProfile} from './profile-storage';
import {isTizen} from './webos/platform';

// Sources found for an episode, kept for a while on the TV. The next episode
// is looked up near the end of the current one, so Up next can start it
// without searching every source again; reopening a title is instant too.
const TTL=(isTizen?10:20)*60*1000,LIMIT=isTizen?6:12;
const entries=new Map<string,{streams:Stream[];at:number}>();
let generation=0;
const profile=()=>currentProfile()?.id??'default';

export function streamCacheKey(type:string,id:string,sources:readonly {url:string;manifest?:{version?:string}}[]){
  return JSON.stringify([generation,profile(),type,id,sources.map(source=>JSON.stringify([source.url,source.manifest?.version??''])).sort()]);
}
// A request started before account change or retry cannot publish into the new
// scope, even when its provider's response arrives after forgetStreams().
export function isCurrentStreamCacheKey(key:string){
  try{const [epoch,owner]=JSON.parse(key);return epoch===generation&&owner===profile();}catch{return false;}
}
export function cachedStreams(key:string,now=Date.now()):Stream[]|undefined{
  if(!isCurrentStreamCacheKey(key))return undefined;
  const hit=entries.get(key);
  if(!hit)return undefined;
  if(now-hit.at>TTL){entries.delete(key);return undefined;}
  return hit.streams;
}
/** Only complete, non-empty answers are kept; a failed search is retried next time. */
export function storeStreams(key:string,streams:Stream[],now=Date.now()){
  if(!streams.length||!isCurrentStreamCacheKey(key))return;
  entries.delete(key);entries.set(key,{streams,at:now});
  while(entries.size>LIMIT)entries.delete(entries.keys().next().value!);
}
/** Retry asks every source again. */
export function forgetStreams(){generation++;entries.clear();}
