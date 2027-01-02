import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import {currentProfile,profileStorage} from './profile-storage';
import {playbackHistory,progressForSync,restoreProgress} from './playback-progress';
import {readLibrary} from './use-saved-list';
import type {Meta} from './media';
import {reconcile,auditTrakt,unmatchedTraktTitles,verifiedTraktCheckpoint,listPayload,historyPayload,identify,type Mapping,type Snapshot,type Checkpoint,type TraktAudit} from './trakt-sync';
import type {ProgressMap,PlaybackProgress} from './playback-progress';
import {refreshTraktCategories,resetTraktCategories,type TraktCategorySummary,type TraktCategory} from './trakt-categories';

type SetTitles=Dispatch<SetStateAction<Meta[]>>;
type Code={url:string;code:string;interval:number};
const bridge=(globalThis as {hasimioDesktop?:{trakt?:(profile:string,action:string,input?:unknown)=>Promise<unknown>}}).hasimioDesktop?.trakt;
const cache='hasimio:trakt-state',mapping='hasimio:trakt-anime';
function errorText(error:unknown){return error instanceof Error?error.message.replace(/^Error invoking remote method .*?Error: /,''):'Could not sync Trakt.';}
function mappings():Mapping[]{return JSON.parse(profileStorage.getItem(mapping)??'[]');}
export function useTrakt(setLibrary:SetTitles,setMetadata:SetTitles){
  const profile=currentProfile()?.id??'default';
  const [connected,setConnected]=useState(false),[busy,setBusy]=useState(false);
  const [code,setCode]=useState<Code>(),[message,setMessage]=useState(''),[audit,setAudit]=useState<TraktAudit>();
  const [categorySummary,setCategorySummary]=useState<TraktCategorySummary>(),[categoryCheckFailed,setCategoryCheckFailed]=useState(false);
  const [maps,setMaps]=useState<Mapping[]>(()=>{try{return mappings();}catch{return [];}});
  const running=useRef(false),active=useRef<string|undefined>(undefined),alive=useRef(true);
  async function invoke<T>(action:string,input?:unknown){
    if(!bridge||!alive.current||currentProfile()?.id!==profile)throw Error('Profile changed.');
    return await bridge(profile,action,input) as T;
  }
  useEffect(()=>{
    alive.current=true;setAudit(undefined);setCategorySummary(undefined);setCategoryCheckFailed(false);
    if(bridge)void invoke<boolean>('status').then(setConnected).catch(e=>setMessage(errorText(e)));
    return ()=>{alive.current=false;};
  },[profile]);
  async function task(fn:()=>Promise<void>){
    if(running.current)return;
    running.current=true;setBusy(true);setMessage('');
    try{await fn();}catch(e){setMessage(errorText(e));}
    finally{running.current=false;setBusy(false);}
  }
  function connect(id:string,redirect:string){
    return task(async()=>{
      const result=await invoke<Code>('connect',{id:id.trim(),redirect:redirect.trim()});
      profileStorage.removeItem(cache);setAudit(undefined);setCode(result);
    });
  }
  useEffect(()=>{
    if(!code)return;
    let cancelled=false,timer:number;
    async function poll(){
      try{
        const ok=await invoke<boolean>('poll');
        if(cancelled)return;
        if(ok){resetTraktCategories();setCategorySummary(undefined);setCategoryCheckFailed(false);setCode(undefined);setConnected(true);return;}
        timer=window.setTimeout(poll,code!.interval);
      }catch(e){if(!cancelled){setMessage(errorText(e));setCode(undefined);}}
    }
    timer=window.setTimeout(poll,code.interval);
    return ()=>{cancelled=true;window.clearTimeout(timer);};
  },[code]);
  function disconnect(){
    return task(async()=>{await invoke('disconnect');setCode(undefined);setConnected(false);setAudit(undefined);resetTraktCategories();setCategorySummary(undefined);setCategoryCheckFailed(false);profileStorage.removeItem(cache);});
  }
  function saveMaps(value:Mapping[]){
    try{profileStorage.setItem(mapping,JSON.stringify(value));setMaps(value);setAudit(undefined);profileStorage.removeItem(cache);setMessage('Mapping saved. Sync to apply changes.');}
    catch(e){setMessage(errorText(e));}
  }
  function sync(){
    if(!connected)return;
    return task(async()=>{
      setMessage('Checking Trakt…');
      let coreCategory:TraktCategory|undefined;
      try{
      const remote=await invoke<Snapshot>('pull');
      if(!alive.current||currentProfile()?.id!==profile)return;
      const previous:Checkpoint=JSON.parse(profileStorage.getItem(cache)??'{}');
      const list=readLibrary().value;
      const raw=progressForSync(),local=playbackHistory();
      const plan=reconcile(remote,list,local,maps,previous,active.current);
      const {completed,paused,add,remove,imported,drop,incoming,titles,checkpoint}=plan;
      const plannedIncoming=Object.entries(incoming);
      // Apply only changes whose local copy is still current. Never resurrect an explicit removal.
      for(const [key,p] of Object.entries(incoming)){
        const old=raw[key];
        if(typeof old==='number'&&old>=p.updatedAt)delete incoming[key];
      }
      if(Object.keys(incoming).length&&!restoreProgress(incoming))throw Error('Cannot save Trakt progress. Check storage.');
      if(imported.length||drop.size){
        setLibrary(items=>[...items.filter(plan.keep),...imported.filter(m=>!items.some(t=>t.id===m.id&&t.type===m.type))]);
        await new Promise(resolve=>window.setTimeout(resolve,150));
      }
      setMetadata(items=>{
        const known=new Set(items.map(t=>t.type+':'+t.id));
        const extra=titles.filter(t=>!known.has(t.type+':'+t.id)).map(t=>({...t,metadataPartial:true}));
        return extra.length?[...items,...extra]:items;
      });
      for(let i=0;i<completed.length;i+=100)await invoke('history',historyPayload(completed.slice(i,i+100)));
      for(const p of paused){
        if(active.current)throw Error('Playback resumed. Remaining positions will sync later.');
        await invoke('start',p);
        await invoke('pause',p);
      }
      for(const [action,keys] of [['watch',add],['remove',remove]] as const){
        for(let i=0;i<keys.length;i+=100)await invoke(action,listPayload(keys.slice(i,i+100)));
      }
      if(!alive.current||currentProfile()?.id!==profile)return;
      const saved=readLibrary().value;
      if((imported.length||drop.size)&&(!saved.every(plan.keep)||!imported.every(m=>saved.some(t=>t.type===m.type&&t.id===m.id))))throw Error('Library changed during sync. Retry after your changes are saved.');
      // Strict read-back: count the actual records that survived persistence.
      // A filtered/evicted bookmark must not be reported as imported merely
      // because the reconciliation plan tried to write it.
      const persisted=Object.fromEntries(Object.entries(progressForSync()).filter((row):row is [string,PlaybackProgress]=>typeof row[1]!=='number')) as ProgressMap;
      const report=auditTrakt(remote,{library:list,history:local},{library:saved,history:persisted},maps,{imported,incoming,remove,watchlistVerified:plan.watchlistVerified});
      profileStorage.setItem(cache,JSON.stringify(verifiedTraktCheckpoint(checkpoint,previous,plannedIncoming,persisted)));
      setAudit(report);
      coreCategory=unmatchedTraktTitles(remote,{library:saved,history:persisted},maps,previous);
      setMessage('Synced at '+new Date(report.checkedAt).toLocaleTimeString()+' · '+report.destination.confirmedSaved+' saved titles + '+report.destination.confirmedProgress+' progress records imported · '+(completed.length+paused.length+add.length+remove.length)+' sent'+(plan.watchlistVerified?'':' · Watch Later deletions and uploads deferred: unmatched Trakt items')+(plan.skipped?' · '+plan.skipped+' unmatched or missing runtime':''));
      }finally{
        // Independent, read-only category refresh: denied/missing/failed list or
        // collection endpoints cannot invalidate a successful core sync or
        // turn a failed core pull into an apparently complete export.
        if(alive.current&&currentProfile()?.id===profile){
          try{
            const summary=await refreshTraktCategories(profile,invoke,coreCategory);
            if(alive.current&&currentProfile()?.id===profile){setCategorySummary(summary);setCategoryCheckFailed(false);}
          }catch{
            if(alive.current&&currentProfile()?.id===profile)setCategoryCheckFailed(true);
          }
        }
      }
    });
  }
  useEffect(()=>{
    if(!connected)return;
    void sync();
    const timer=window.setInterval(sync,5*60*1000);
    let after:number;
    const schedule=()=>{if(active.current)return;window.clearTimeout(after);after=window.setTimeout(sync,5500);};
    const playing=(event:Event)=>{
      const key=(event as CustomEvent<string>).detail;
      if(active.current===key)return;
      active.current=key;
      const media=identify(key,maps),p=playbackHistory()[key];
      if(media)void invoke('start',{...media,progress:p&&!p.completed?Math.min(99,100*p.position/p.duration):0}).catch(e=>setMessage(errorText(e)));
    };
    const pause=(event:Event)=>{
      const key=(event as CustomEvent<string>).detail;
      if(key!==active.current)return;
      active.current=undefined;
      const media=identify(key,maps),p=playbackHistory()[key];
      if(media&&p&&p.position>0){
        const progress=p.completed?100:Math.min(99.99,100*p.position/p.duration);
        if(progress>=1)void invoke(p.completed?'stop':'pause',{...media,progress}).catch(e=>setMessage(errorText(e)));
      }
      schedule();
    };
    window.addEventListener('hasimio:trakt-start',playing);
    window.addEventListener('hasimio:trakt-pause',pause);
    window.addEventListener('hasimio:playback-progress',schedule);
    window.addEventListener('hasimio:local-data',schedule);
    return ()=>{
      clearInterval(timer);clearTimeout(after);
      window.removeEventListener('hasimio:trakt-start',playing);
      window.removeEventListener('hasimio:trakt-pause',pause);
      window.removeEventListener('hasimio:playback-progress',schedule);
      window.removeEventListener('hasimio:local-data',schedule);
    };
  },[connected,maps]);
  return bridge?{connected,code,message,audit,categorySummary,categoryCheckFailed,busy,connect,disconnect,sync,maps,saveMaps}:undefined;
}
export type TraktState=NonNullable<ReturnType<typeof useTrakt>>;
