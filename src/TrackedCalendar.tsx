import {useEffect,useMemo,useRef,useState} from 'react';
import {type Meta,type Addon} from './media';
import type {LibraryItem} from './library-view';
import Calendar from './Calendar';
import {calendarQueue,calendarSchedule,calendarSeeds,canFetchDates,resolvedSchedule,scanCalendar,titleKey,type CalendarCache,type ScanState} from './calendar-tracking';

// One in-memory schedule cache per installed extension configuration; profile
// switches reload the app. No writes to Watch Later, playback history or Trakt.
const caches=new WeakMap<Addon[],CalendarCache>();
const stateOfNetwork=():ScanState=>typeof navigator!=='undefined'&&navigator.onLine===false?'offline':typeof document!=='undefined'&&document.visibilityState==='hidden'?'hidden':'ready';
export default function TrackedCalendar({items,addons,tick,onOpen,onDiscover}:{items:LibraryItem[];addons:Addon[];tick:number;onOpen:(meta:Meta,videoId?:string)=>void;onDiscover:()=>void}){
  const cache=useMemo(()=>{let c=caches.get(addons);if(!c){c=new Map();caches.set(addons,c);}return c;},[addons]);
  const seeds=useMemo(()=>calendarSeeds(items),[items]);
  const members=useMemo(()=>JSON.stringify(seeds.map(titleKey).sort()),[seeds]);
  const [revision,update]=useState(0),[force,setForce]=useState(0),[net,setNet]=useState<ScanState>(stateOfNetwork);
  const [status,setStatus]=useState<ScanState>('ready');
  const current=useRef(seeds);current.current=seeds;
  useEffect(()=>{
    const updateNet=()=>setNet(stateOfNetwork());
    window.addEventListener('online',updateNet);window.addEventListener('offline',updateNet);document.addEventListener('visibilitychange',updateNet);
    return ()=>{window.removeEventListener('online',updateNet);window.removeEventListener('offline',updateNet);document.removeEventListener('visibilitychange',updateNet);};
  },[]);
  useEffect(()=>{
    if(net!=='ready'){setStatus(net);return;}
    const ctl=new AbortController(),live=current.current;
    const keys=new Set(live.map(titleKey));for(const key of cache.keys())if(!keys.has(key))cache.delete(key);
    const queue=calendarQueue(live,cache,addons,force);
    if(!queue.length){setStatus('ready');return;}
    setStatus('checking');
    // Coalesce fast local replies; render settled schedules progressively.
    let timer:ReturnType<typeof setTimeout>|undefined;
    const flush=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;if(!ctl.signal.aborted)update(n=>n+1);};
    void scanCalendar(queue,cache,addons,ctl.signal,()=>{timer??=setTimeout(flush,450);},{onBackoff:waiting=>setStatus(waiting?'paused':'checking')}).then(result=>{
      if(!ctl.signal.aborted){flush();setStatus(result);}
    });
    return ()=>{ctl.abort();if(timer!==undefined)clearTimeout(timer);};
  },[members,addons,cache,net,force,tick]);
  const compact=useMemo(()=>new WeakMap<Meta,Meta>(),[addons]);
  const dates=useMemo(()=>{
    const schedules=new Map<string,Meta>();
    for(const seed of seeds){
      let m=resolvedSchedule(seed,cache);
      if(m===seed){
        let s=compact.get(seed);
        if(!s){s=calendarSchedule(seed);if(!canFetchDates(seed,addons))s={...s,metadataError:'No matching metadata provider for this title.'};compact.set(seed,s);}
        m=s;
      }
      const k=titleKey(m),old=schedules.get(k);
      if(!old||(m.metadataFetchedAt??0)>(old.metadataFetchedAt??0))schedules.set(k,m);
    }
    return [...schedules.values()];
  },[seeds,cache,compact,addons,revision]);
  // The compact calendar copy is never used as a complete playback episode list.
  const open=(meta:Meta,id?:string)=>onOpen({...meta,metadataFetchedAt:undefined,metadataPartial:true},id);
  return <Calendar library={dates} syncing={status==='checking'||status==='paused'} scanStatus={status} onRefresh={()=>setForce(Date.now())} onOpen={open} onDiscover={onDiscover}/>;
}
