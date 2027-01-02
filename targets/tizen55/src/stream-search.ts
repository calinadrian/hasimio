import {getJson,resourceUrl,safeHttp,type Addon,type Stream} from './media';
import {debridHeaders} from './debrid';
import {peerMode,isTizenStandalone,standaloneHttpsUrl} from './webos/platform';

export const SOURCE_TIMEOUT_MS=20000;
export type StreamSearchState={streams:Stream[];pending:number;failed:string[]};

const nonnegativeInteger=(value:unknown):value is number=>
  typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;

// Installed extensions supply plain JSON. Validate once before the result is
// published, cached, rendered or used to select a file for automatic playback.
function readStream(value:unknown):Stream|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const row=value as Record<string,unknown>,stream:Stream={};
  if(typeof row.infoHash==='string'&&/^[a-f\d]{40}$/i.test(row.infoHash)){
    // Ignoring a bad file index could launch the wrong episode from a pack.
    if(row.fileIdx!=null&&!nonnegativeInteger(row.fileIdx))return;
    stream.infoHash=row.infoHash;
    if(row.fileIdx!=null)stream.fileIdx=row.fileIdx;
  }
  for(const key of ['url','externalUrl'] as const){
    if(typeof row[key]==='string'&&safeHttp(row[key]))stream[key]=row[key];
  }
  if(typeof row.ytId==='string'&&/^[\w-]+$/.test(row.ytId))stream.ytId=row.ytId;
  if(isTizenStandalone){if(standaloneHttpsUrl(stream.url)){delete stream.infoHash;delete stream.fileIdx;}
    else if(peerMode() && stream.infoHash && (stream.fileIdx??0)<=255){delete stream.url;}
    else return;delete stream.externalUrl;delete stream.ytId;}
  if(!stream.infoHash&&!stream.url&&!stream.externalUrl&&!stream.ytId)return;

  for(const key of ['name','title','provider','quality','codec','filename'] as const){
    if(typeof row[key]==='string')stream[key]=row[key];
  }
  if(nonnegativeInteger(row.seeders))stream.seeders=row.seeders;
  if(typeof row.sizeBytes==='number'&&Number.isFinite(row.sizeBytes)&&row.sizeBytes>=0)stream.sizeBytes=row.sizeBytes;
  if(row.debrid==='cached'||row.debrid==='uncached')stream.debrid=row.debrid;
  if(Array.isArray(row.alsoFrom))stream.alsoFrom=row.alsoFrom.filter(item=>typeof item==='string');
  if(row.subtitleTrack&&typeof row.subtitleTrack==='object'){
    const {url,label,language}=row.subtitleTrack as Record<string,unknown>;
    if(typeof url==='string'&&safeHttp(url)&&typeof label==='string'&&typeof language==='string'){
      stream.subtitleTrack={url,label,language};
    }
  }
  return stream;
}

/** One row per torrent file: the same release found by several sources (Torrentio and The Pirate Bay both list
 *  most popular torrents) is merged. The kept record is the first that names its file, with the highest seeder
 *  count seen; the other sources' names go to `alsoFrom`. Different files of one torrent (season packs) and
 *  direct links stay separate. */
export function mergeDuplicateStreams(streams:Stream[],sourceNames:string[]=[]):Stream[]{
  const merged:Stream[]=[],names:(string|undefined)[]=[],byHash=new Map<string,number[]>();
  streams.forEach((stream,index)=>{
    const hash=stream.infoHash?.toLowerCase(),name=stream.provider||sourceNames[index];
    if(!hash){merged.push(stream);names.push(name);return;}
    const slots=byHash.get(hash)??[];
    const at=slots.find(slot=>{const kept=merged[slot];return kept.fileIdx===undefined||stream.fileIdx===undefined||kept.fileIdx===stream.fileIdx;});
    if(at===undefined){byHash.set(hash,[...slots,merged.length]);merged.push(stream);names.push(name);return;}
    const kept=merged[at],swap=kept.fileIdx===undefined&&stream.fileIdx!==undefined;
    const keep=swap?stream:kept,other=swap?kept:stream,keepName=swap?name:names[at],otherName=swap?names[at]:name;
    const seeders=Math.max(kept.seeders??-1,stream.seeders??-1),sizeBytes=keep.sizeBytes??other.sizeBytes;
    const alsoFrom=[...new Set([...(kept.alsoFrom??[]),...(stream.alsoFrom??[]),...(otherName?[otherName]:[])])].filter(item=>item!==keepName);
    merged[at]={...keep,...(seeders>=0?{seeders}:{}),...(sizeBytes!==undefined?{sizeBytes}:{}),...(alsoFrom.length?{alsoFrom}:{})};
    names[at]=keepName;
  });
  return merged;
}

// Publish each provider independently; preserve extension order regardless of response order.
export async function searchStreams(sources:Addon[],type:string,id:string,signal:AbortSignal,onUpdate:(state:StreamSearchState)=>void){
  const results:Stream[][]=sources.map(()=>[]),failed:string[]=[];
  let pending=sources.length;
  const publish=()=>{if(signal.aborted)return;const names=results.flatMap((list,index)=>list.map(()=>sources[index].manifest.name));onUpdate({streams:mergeDuplicateStreams(results.flat(),names),pending,failed:[...failed]});};
  publish();
  await Promise.all(sources.map(async(source,index)=>{
    try{
      const payload=await getJson<{streams:unknown}>(resourceUrl(source.url,'stream',type,id),signal,SOURCE_TIMEOUT_MS,debridHeaders(source.url));
      if(!Array.isArray(payload?.streams))throw new Error('Invalid stream response.');
      const valid=payload.streams.map(readStream).filter(stream=>stream!==undefined);
      if(!isTizenStandalone&&payload.streams.length&&!valid.length)throw new Error('No valid stream entries.');
      results[index]=valid;
    }catch{failed.push(source.manifest.name);}
    finally{pending--;publish();}
  }));
}

