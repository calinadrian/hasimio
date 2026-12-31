import {loadCatalog,loadMetadata,type CatalogRow} from './catalogs';
import {releaseTime,supports,type Addon,type Meta} from './media';
import {searchStreams} from './stream-search';

// This shelf checks availability metadata only. Never starts playback, inspects
// a torrent, fetches media, or assumes an advertised link will play.
export const ROMANIAN_BATCH=12;
const TITLE_WORKERS=3,PROVIDER_BATCH=2,TITLE_TIMEOUT=12000;
const TTLS={available:30*60_000,empty:10*60_000,unknown:90_000};
export type Availability=keyof typeof TTLS;
type Result={status:Availability;expires:number};
export type RomanianScope={id:number;cache:Map<string,Result>};
export type RomanianState={scope:number;remaining:Meta[];morePages:boolean;checked:number;unknown:number;hasProviders:boolean};
let sequence=0;
export function createRomanianScope():RomanianScope{return {id:++sequence,cache:new Map()};}
export const isRomanianRow=(row:{key?:string})=>row.key==='org.hasimio.titles:series:romanian';
const seriesSources=(addons:Addon[])=>addons.filter(a=>!a.builtin&&a.enabled&&a.manifest.resources.some(resource=>{const r=typeof resource==='string'?{name:resource}:resource;return r.name==='stream'&&(r.types??a.manifest.types).includes('series');}));
export function prepareRomanianRow(row:CatalogRow,scope:RomanianScope,addons?:Addon[]):CatalogRow{
  const hasProviders=addons===undefined||seriesSources(addons).length>0;
  return {...row,items:[],hasMore:hasProviders&&(!!row.items.length||row.hasMore),romanian:{scope:scope.id,remaining:hasProviders?row.items:[],morePages:hasProviders&&row.hasMore,checked:0,unknown:0,hasProviders}};
}

export function representativeEpisodes(meta:Meta,now=Date.now()){
  const episodes=(meta.videos??[]).filter(v=>v.id.startsWith(meta.id+':')&&/^tt\d+:\d+:\d+$/.test(v.id)&&
    Number(v.id.split(':')[1])>0&&Number(v.id.split(':')[2])>0&&v.aired!==false&&(releaseTime(v.released)??0)<=now)
    .sort((a,b)=>Number(a.id.split(':')[1])-Number(b.id.split(':')[1])||Number(a.id.split(':')[2])-Number(b.id.split(':')[2]));
  // Try the first actual episode, then a different real episode. Don't
  // fabricate S01E01 when the metadata doesn't identify an episode.
  return [...new Set([episodes[0]?.id,episodes[episodes.length-1]?.id].filter((id):id is string=>!!id))];
}
type Dependencies={metadata:typeof loadMetadata;search:typeof searchStreams;catalog:typeof loadCatalog;now:()=>number};
const real:Dependencies={metadata:loadMetadata,search:searchStreams,catalog:loadCatalog,now:Date.now};

export async function inspectRomanianTitle(meta:Meta,addons:Addon[],signal:AbortSignal,deps:Dependencies=real):Promise<Availability>{
  if(signal.aborted)return 'unknown';
  const candidates=seriesSources(addons);
  if(!candidates.length)return 'empty';
  const deadline=AbortSignal.timeout(TITLE_TIMEOUT);
  const bounded=AbortSignal.any([signal,deadline]);
  try{
    const metadata=addons.filter(a=>supports(a,'meta','series',meta.id)).sort((a,b)=>Number(b.url===meta.sourceUrl)-Number(a.url===meta.sourceUrl)).slice(0,2);
    const details=meta.videos?.length?meta:await deps.metadata(meta,metadata,bounded);
    if(bounded.aborted||details.metadataError)return 'unknown';
    const episodes=representativeEpisodes(details,deps.now());
    if(!episodes.length)return 'unknown';
    let failed=Boolean(details.metadataPartial);
    for(const id of episodes){
      const sources=candidates.filter(a=>supports(a,'stream','series',id));
      for(let offset=0;offset<sources.length;offset+=PROVIDER_BATCH){
        if(bounded.aborted)return 'unknown';
        const stop=new AbortController(),request=AbortSignal.any([bounded,stop.signal]);
        let found=false;
        try{
          await deps.search(sources.slice(offset,offset+PROVIDER_BATCH),'series',id,request,state=>{
            if(bounded.aborted)return;
            if(state.failed.length)failed=true;
            // Same automatic-play eligibility as the player: uncached debrid
            // needs a separate download. Keep checking for an actual source;
            // a low-seeder torrent remains a possible bounded last resort.
            if(state.streams.some(stream=>stream.debrid!=='uncached'&&(stream.infoHash||stream.url))){
              found=true;stop.abort();
            }
          });
        }catch{failed=true;}
        if(signal.aborted)return 'unknown';
        if(found)return 'available';
        if(bounded.aborted)return 'unknown';
      }
    }
    return failed?'unknown':'empty';
  }catch{return 'unknown';}
}

/** Scan only one explicitly requested chunk; even a completely empty page
 * leaves the next chunk reachable without issuing a cascade of requests. */
export async function scanRomanianRow(row:CatalogRow,scope:RomanianScope,addons:Addon[],signal:AbortSignal,deps:Dependencies=real):Promise<CatalogRow>{
  const state=row.romanian;
  if(!state||state.scope!==scope.id||signal.aborted)throw new DOMException('Aborted','AbortError');
  let remaining=state.remaining,skip=row.skip,morePages=state.morePages;
  if(!remaining.length&&morePages){
    const raw=await deps.catalog(row.addon,row.catalog,'',skip,signal);
    remaining=raw.items;
    morePages=raw.hasMore&&raw.skip>skip;
    skip=raw.skip;
  }
  const batch=remaining.slice(0,ROMANIAN_BATCH),tail=remaining.slice(batch.length);
  const results:Availability[]=new Array(batch.length);
  let next=0;
  await Promise.all(Array.from({length:Math.min(TITLE_WORKERS,batch.length)},async()=>{
    for(let i=next++;i<batch.length&&!signal.aborted;i=next++){
      const meta=batch[i],hit=scope.cache.get(meta.id);
      if(hit&&hit.expires>deps.now()){results[i]=hit.status;continue;}
      const status=await inspectRomanianTitle(meta,addons,signal,deps);
      if(signal.aborted)break;
      results[i]=status;
      scope.cache.set(meta.id,{status,expires:deps.now()+TTLS[status]});
    }
  }));
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  const positives=batch.filter((_,i)=>results[i]==='available');
  const now=deps.now();
  // Any displayed positive can expire; drop it when adding a new batch.
  const current=row.items.filter(meta=>{const hit=scope.cache.get(meta.id);return hit?.status==='available'&&hit.expires>now;});
  const items=[...new Map([...current,...positives].map(meta=>[meta.id,meta])).values()];
  return {...row,items,skip,hasMore:!!tail.length||morePages,romanian:{...state,remaining:tail,morePages,checked:state.checked+batch.length,unknown:state.unknown+results.filter(status=>status==='unknown').length}};
}
