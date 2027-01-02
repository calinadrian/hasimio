import {loadMetadata} from './catalogs';
import {supports,validRelease,type Addon,type Meta,type Video} from './media';

type Projection={meta:Meta;calendarMeta?:Meta;watching:boolean;saved:boolean};
export const titleKey=(m:Meta)=>m.type+':'+m.id;
export function calendarSeeds(items:readonly Projection[]):Meta[]{
  // projectLibrary owns cross-provider identities; never merge by title text.
  // Choose one provider and its episode numbering, independent of Resume.
  const ranked=items.map(i=>({meta:i.calendarMeta??i.meta,rank:(i.calendarMeta??i.meta).type==='movie'?3:i.watching?0:i.saved?1:2}));
  const seen=new Set<string>();
  return ranked.sort((a,b)=>a.rank-b.rank).map(i=>i.meta).filter(m=>{
    const k=titleKey(m);if(seen.has(k))return false;seen.add(k);return true;
  });
}

// Keep only concrete dates and small display fields in the session cache, not artwork
// payloads or undated episode placeholders. IDs are always from this same provider.
export function calendarSchedule(meta:Meta):Meta{
  const {videos,description:_desc,...title}=meta;
  const ids=new Set<string>(),slots=new Set<string>();const dates:Video[]=[];
  for(const v of videos??[]){
    if(!v.id||!validRelease(v.released)||ids.has(v.id))continue;
    const slot=v.season!=null&&v.season>0&&v.episode!=null&&v.episode>0?v.season+':'+v.episode:undefined;
    if(slot&&slots.has(slot))continue;
    ids.add(v.id);if(slot)slots.add(slot);
    dates.push({id:v.id,released:v.released,title:v.title??v.name,episode:v.episode,season:v.season,seasonName:v.seasonName});
  }
  return {...title,videos:dates};
}
export function canFetchDates(m:Meta,addons:Addon[]){
  return m.id.startsWith('open:')||addons.some(a=>!a.builtin&&supports(a,'meta',m.type,m.id));
}
export type CalendarCache=Map<string,Meta>;
export function resolvedSchedule(seed:Meta,cache:CalendarCache){
  const cached=cache.get(titleKey(seed));
  return cached&&(cached.metadataFetchedAt??0)>=(seed.metadataFetchedAt??0)?cached:seed;
}
export function calendarQueue(seeds:Meta[],cache:CalendarCache,addons:Addon[],after=0,now=Date.now()){
  return seeds.filter(m=>{
    if(!canFetchDates(m,addons))return false;
    const s=resolvedSchedule(m,cache),t=s.metadataFetchedAt??0;
    return !t||t<after||now-t>=(s.metadataError?10*60e3:s.metadataPartial?60e3:6*3600e3);
  });
}
const pause=(ms:number,signal:AbortSignal)=>new Promise<void>(resolve=>{
  if(signal.aborted||ms===0){resolve();return;}
  const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};
  const timer=setTimeout(done,ms);signal.addEventListener('abort',done,{once:true});
});
export type ScanState='ready'|'checking'|'paused'|'offline'|'hidden';
// Two titles per wave; finite retry for a provider's partial schedule and a temporary
// backoff after provider errors. A missing title must never truncate the queue.
// Failure leaves known dates intact. Unmount / loss of connectivity aborts.
export async function scanCalendar(metas:Meta[],cache:CalendarCache,addons:Addon[],signal:AbortSignal,
  onBatch:()=>void,{load=loadMetadata,delay=300,partialDelay=1600,failureDelay=15000,onBackoff}:{load?:typeof loadMetadata;delay?:number;partialDelay?:number;failureDelay?:number;onBackoff?:(waiting:boolean)=>void}={}):Promise<'ready'>{
  let failed=0;const partial:Meta[]=[];
  for(const [pass,batch] of [metas,partial].entries()){
    if(pass&&batch.length)await pause(partialDelay,signal);
    for(let i=0;i<batch.length&&!signal.aborted;i+=2){
      const answers=await Promise.all(batch.slice(i,i+2).map(async original=>{
        const current=resolvedSchedule(original,cache);
        const key=titleKey(original);
        // Kitsu may return the merged series ID. Requests and caches stay keyed by
        // the original tracked identity, while clicks use the returned provider IDs.
        try{return {key,m:await load(current,addons,signal),original};}
        catch{return {key,m:{...current,metadataError:'Release information could not be updated.',metadataFetchedAt:Date.now()},original};}
      }));
      if(signal.aborted)break;
      for(const {key,m,original} of answers){
        cache.set(key,calendarSchedule(m));failed=m.metadataError?failed+1:0;
        if(!pass&&m.metadataPartial&&!m.metadataError)partial.push(original);
      }
      onBatch();
      if(failed>=6&&i+2<batch.length){
        // Metadata providers also use generic failures for a missing individual
        // show. Back off, then continue with the remaining titles, not row one.
        onBackoff?.(true);await pause(failureDelay,signal);if(signal.aborted)break;onBackoff?.(false);failed=0;
      }
      if(i+2<batch.length)await pause(delay,signal);
    }
  }
  return 'ready';
}
