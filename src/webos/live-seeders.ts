import {useEffect,useMemo,useState} from 'react';
import type {Stream} from '../media';
import {engineUrl} from '../engine';
import {LIVE_SEEDER_WAIT_MS} from '../quick-play';

// Indexes report stale seeder counts (a source listed with 617 seeders had 1
// live seeder). The TV service asks the trackers for live counts so Play ranks
// sources by swarms that can actually deliver.

/** Live counts replace listed ones. A single reachable seeder can supply the whole file. */
export function withLiveSeeders(streams:Stream[],counts:Record<string,number>):Stream[]{
  return streams.map(stream=>{
    const live=stream.infoHash?counts[stream.infoHash.toLowerCase()]:undefined;
    return live===undefined?stream:{...stream,seeders:live};
  });
}

// Counts already asked for, including the next episode's sources looked up
// before it starts, so its Play does not wait for the trackers again.
const KNOWN_TTL=10*60*1000;
const known=new Map<string,{count:number;at:number}>();
const checking=new Map<string,Promise<void>>();

function remembered(hash:string,now=Date.now()){const hit=known.get(hash);return hit&&now-hit.at<KNOWN_TTL?hit.count:undefined;}
const hashesOf=(streams:Stream[])=>Array.from(new Set(streams.flatMap(stream=>stream.infoHash?[stream.infoHash.toLowerCase()]:[])));

async function askSwarm(hashes:string[]):Promise<Record<string,number>>{
  const response=await fetch(engineUrl('/api/torrents/swarm'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({hashes}),signal:AbortSignal.timeout(LIVE_SEEDER_WAIT_MS)});
  const body=await response.json() as {seeders?:Record<string,number>};
  const seeders=body?.seeders??{},now=Date.now();
  for(const [hash,count] of Object.entries(seeders))known.set(hash,{count,at:now});
  if(known.size>3000)known.clear();
  return seeders;
}

// Shares a bounded tracker request between playback, partial provider arrivals
// and next-episode prefetch. A changed candidate set doesn't destroy a shared
// request; the old component simply ignores its completion.
function refreshCounts(hashes:string[]):Promise<void>{
  const missing=hashes.filter(hash=>remembered(hash)===undefined).slice(0,140);
  const waits=new Set<Promise<void>>(),fresh:string[]=[];
  for(const hash of missing){const job=checking.get(hash);if(job)waits.add(job);else fresh.push(hash);}
  if(fresh.length){
    const job=askSwarm(fresh).then(()=>undefined,()=>undefined).finally(()=>{
      for(const hash of fresh)if(checking.get(hash)===job)checking.delete(hash);
    });
    for(const hash of fresh)checking.set(hash,job);
    waits.add(job);
  }
  return Promise.all([...waits]).then(()=>undefined);
}

/** Looks up live counts ahead of time (the next episode's sources). */
export function prefetchLiveSeeders(streams:Stream[]):Promise<void>{return refreshCounts(hashesOf(streams));}

export function useLiveSeeders(streams:Stream[],enabled:boolean){
  const [check,setCheck]=useState<{key:string;pending:boolean}>({key:'',pending:false});
  const all=enabled?hashesOf(streams).sort():[];
  const key=all.join(',');
  useEffect(()=>{
    if(!all.length)return;
    const missing=all.some(hash=>remembered(hash)===undefined);
    let live=true;
    setCheck({key,pending:missing});
    if(!missing)return;
    // The dependency is the stable candidate set, NOT a ref of already asked
    // hashes. Updating pending cannot dispose its own timer or response.
    const timer=setTimeout(()=>{if(live)setCheck({key,pending:false});},LIVE_SEEDER_WAIT_MS);
    void refreshCounts(all).finally(()=>{clearTimeout(timer);if(live)setCheck({key,pending:false});});
    return()=>{live=false;clearTimeout(timer);};
  },[enabled,key]);
  const counts=useMemo(()=>{
    const result:Record<string,number>={};
    for(const hash of all){const count=remembered(hash);if(count!==undefined)result[hash]=count;}
    return result;
  },[check,key]);
  // New episode/no hashes cannot inherit an old pending flag. For the first
  // render of a new set, account for the effect not having started yet.
  return {counts,pending:!!all.length&&(check.key===key?check.pending:all.some(hash=>remembered(hash)===undefined))};
}
