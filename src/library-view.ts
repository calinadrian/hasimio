import type {Meta} from './media';
import {titleProgress,type ProgressMap,type PlaybackProgress,type CardProgress} from './playback-progress';
import {isAnimeTitle,linkDisplayIdentities,titleKind,type IdentitySource} from './library-identity';
import {unknownTitleName} from './progress-titles';
import type {Mapping} from './trakt-sync';

export const libraryStatuses=[
  ['all','All titles'],['saved','Watch later'],['watching','In progress'],['watched','Watched history'],
  ['finished','Finished'],['unstarted','Not started'],
] as const;
export type LibraryStatus=typeof libraryStatuses[number][0];
export type LibrarySource=IdentitySource&{key:string;name:string;kind:'collection'|'list'|'watchparts'|'unmatched';status:'verified'|'stale'|'unavailable';titles:Meta[];unmatched:number;observations?:readonly {type:'movie'|'series';id:string;watchLater?:boolean;watched?:boolean;inProgress?:boolean}[]};
export type LibraryItem={meta:Meta;calendarMeta?:Meta;memberKeys:Set<string>;metadataCandidates:Meta[];savedMembers:Meta[];anime:boolean;resume?:{recordKey:string;videoId:string;progress:CardProgress};sourceKeys:Set<string>;unknownState:boolean;remoteWatchLater:boolean;remoteStateLabel?:string;saved:boolean;watching:boolean;watched:boolean;finished:boolean;lastActivity:number};
export function inLibraryView(item:LibraryItem,status:LibraryStatus){
  return status==='all'||(status==='saved'?item.saved||item.remoteWatchLater:status==='unstarted'?!item.unknownState&&!item.watched&&!item.watching:item[status]);
}
const key=(m:Meta)=>m.type+':'+m.id;
function titleKeyFor(record:string,titleKey?:string){
  if(titleKey)return titleKey;
  // Older playback rows did not always store the parent. Only strip a known episode suffix.
  return /^(series:tt\d+):\d+:\d+$/.exec(record)?.[1]??/^(series:kitsu:\d+):\d+$/.exec(record)?.[1]??record;
}
function quality(m:Meta){return (m.name===unknownTitleName?-1e6:0)+(m.videos?.length??0)*2+Number(!m.metadataPartial)+Number(!!m.poster)/2;}

/** A read-only view, never input to sync, backup or Watch later mutations. Only a
 * saved title, explicit list/collection membership, or genuine playback creates a row; browsing/cached metadata alone cannot. */
export function projectLibrary(saved:Meta[],history:ProgressMap,known:Meta[],mapping:readonly Mapping[]=[],sources:readonly LibrarySource[]=[]){
  const roots=new Map<string,string>();
  function root(k:string):string{
    let next=roots.get(k),id=k;
    while(next&&next!==id){id=next;next=roots.get(id);}
    if(id!==k)roots.set(k,id);
    return id;
  }
  function link(a:string,b:string){const x=root(a),y=root(b);if(x!==y)roots.set(y,x);}
  const best=new Map<string,Meta>();
  const metas=[...known,...sources.flatMap(s=>s.titles),...saved];
  for(const meta of metas){
    const identity=key(meta),old=best.get(identity);
    if(!old||quality(meta)>quality(old))best.set(identity,meta);
  }
  const byKitsu=new Map<string,Mapping>();
  for(const m of mapping){
    const type=m.movie?'movie':'series';link(type+':'+m.imdb,type+':'+m.kitsu);byKitsu.set(type+':'+m.kitsu,m);
  }
  linkDisplayIdentities(metas,sources,root,link,mapping.map(m=>(m.movie?'movie':'series')+':'+m.imdb));
  function videoToken(type:string,id:string){
    const parts=/^(kitsu:\d+):(\d+)$/.exec(id),map=parts&&byKitsu.get(type+':'+parts[1]);
    return map&&!map.movie?map.imdb+':'+map.season+':'+(+parts![2]+map.offset):id;
  }
  type Resume={recordKey:string;id:string;videoId:string;p:PlaybackProgress};
  type Group={members:Set<string>;savedMembers:Meta[];resumes:Resume[];latestDone:Map<string,number>;sourceKeys:Set<string>;unknownState:boolean;remoteWatched:boolean;remoteInProgress:boolean;remoteWatchLater:boolean;remoteStale:boolean;saved?:Meta;savedOrder:number;active:boolean;watched:boolean;titleMark:boolean;last:number;done:Set<string>};
  const groups=new Map<string,Group>();
  function group(id:string){
    const canonical=root(id);let g=groups.get(canonical);
    if(!g){g={members:new Set(),savedMembers:[],resumes:[],latestDone:new Map(),sourceKeys:new Set(),unknownState:false,remoteWatched:false,remoteInProgress:false,remoteWatchLater:false,remoteStale:false,savedOrder:-1,active:false,watched:false,titleMark:false,last:0,done:new Set()};groups.set(canonical,g);}
    g.members.add(id);return g;
  }
  saved.forEach((meta,index)=>{const g=group(key(meta));g.saved=meta;g.savedMembers.push(meta);g.savedOrder=index;});
  for(const source of sources)for(const m of source.titles){
    const g=group(key(m));g.sourceKeys.add(source.key);
    if(source.kind==='unmatched')g.unknownState=true;
  }
  for(const source of sources)if(source.kind==='unmatched')for(const observation of source.observations??[]){
    const g=groups.get(root(observation.type+':'+observation.id));if(!g)continue;
    if(source.status!=='verified'){g.remoteStale=true;continue;}
    g.remoteWatched||=!!observation.watched;g.remoteInProgress||=!!observation.inProgress;g.remoteWatchLater||=!!observation.watchLater;
  }
  for(const [record,p] of Object.entries(history)){
    if(!p.completed&&!(p.position>0))continue;
    const id=titleKeyFor(record,p.titleKey),cut=id.indexOf(':');
    if(cut<1||cut===id.length-1||!['movie','series','anime'].includes(id.slice(0,cut)))continue;
    const g=group(id),video=p.videoId??record.slice(record.indexOf(':')+1);
    g.last=Math.max(g.last,p.updatedAt);g.active=true;
    const token=id.startsWith('movie:')?'movie':videoToken(id.slice(0,cut),video);
    if(p.completed){
      g.watched=true;g.done.add(videoToken(id.slice(0,cut),video));g.latestDone.set(token,Math.max(g.latestDone.get(token)??0,p.updatedAt));
      if(record===id)g.titleMark=true;
    }else if(p.position>0)g.resumes.push({recordKey:record,id,videoId:video,p});
  }
  // Preserve all member identities. Choose artwork/episode metadata separately
  // from the exact provider that owns the resume point.
  for(const [id] of best){const g=groups.get(root(id));if(g)g.members.add(id);}
  const rows:LibraryItem[]=[];
  for(const g of [...groups.values()].sort((a,b)=>b.savedOrder-a.savedOrder||b.last-a.last)){
    let meta=g.saved&&(best.get(key(g.saved))??g.saved),candidate:Meta|undefined,calendarMeta:Meta|undefined,anime=false;
    const availableMetas:Meta[]=[];
    const required=new Set<string>();let seasonMapping=false,fullSeries=false;
    for(const id of g.members){
      const m=best.get(id);
      if(!m)continue;availableMetas.push(m);anime||=isAnimeTitle(m);
      const calendarScore=(m:Meta)=>quality(m)+(m.videos?.filter(v=>v.released||v.aired!==undefined).length??0)*4+Number(/^tt\d+$/.test(m.id));
      if(!calendarMeta||calendarScore(m)>calendarScore(calendarMeta))calendarMeta=m;
      if(!candidate||quality(m)>quality(candidate))candidate=m;
      const all=m.videos?.filter(v=>v.episode!=null)??[],regular=all.filter(v=>v.season!==0);
      if(!m.metadataPartial&&!m.metadataError)for(const v of regular.length?regular:all)required.add(videoToken(m.type,v.id));
      // A Kitsu mapping can cover only one season of a larger show.
      if(m.type!=='movie'&&byKitsu.has(id))seasonMapping=true;
      if(/^series:tt\d+$/.test(id)&&all.length&&!m.metadataError&&!m.metadataPartial)fullSeries=true;
    }
    const active=g.resumes.filter(r=>{
      const token=r.id.startsWith('movie:')?'movie':videoToken(r.id.slice(0,r.id.indexOf(':')),r.videoId);
      return (g.latestDone.get(token)??0)<r.p.updatedAt;
    }).sort((a,b)=>b.p.updatedAt-a.p.updatedAt)[0];
    if(active){
      // Never replace an absolute IMDb episode id with a Kitsu season offset
      // inferred from a title-level match. Choose the exact stored provider.
      const owner=best.get(active.id)??availableMetas.find(m=>m.type===active.id.slice(0,active.id.indexOf(':'))&&m.videos?.some(v=>v.id===active.videoId));
      if(owner)meta=owner;
      else{
        const split=active.id.indexOf(':');meta={type:active.id.slice(0,split),id:active.id.slice(split+1),name:candidate?.name??unknownTitleName,metadataPartial:true};
      }
    }
    meta??=candidate;
    if(!meta){const id=g.members.values().next().value!,cut=id.indexOf(':');meta={type:id.slice(0,cut),id:id.slice(cut+1),name:unknownTitleName,metadataPartial:true};}
    if(meta.name===unknownTitleName)meta={...meta,name:unknownTitleName+' · '+meta.id};
    const resume=active&&{recordKey:active.recordKey,videoId:active.videoId,progress:titleProgress(meta,history,new Map([[key(meta),[[active.recordKey,active.p]]]]))!};
    const finished=!resume&&g.watched&&(meta.type==='movie'||(g.titleMark&&!seasonMapping)||((!seasonMapping||fullSeries)&&required.size>0&&[...required].every(id=>g.done.has(id))));
    const remoteStateLabel=g.unknownState?[
      g.remoteWatched?'Watched':undefined,g.remoteInProgress?'In progress':undefined,g.remoteWatchLater?'Watch later':undefined,
    ].filter(Boolean).join(' · ')|| (g.remoteStale?'Last synced · Not verified':'Trakt · Status unresolved'):undefined;
    rows.push({meta,calendarMeta,memberKeys:g.members,metadataCandidates:availableMetas,savedMembers:g.savedMembers,anime,resume,sourceKeys:g.sourceKeys,unknownState:g.unknownState&&!g.active,remoteWatchLater:g.remoteWatchLater,remoteStateLabel,saved:!!g.saved,
      watched:g.watched||g.remoteWatched,watching:g.active&&!finished||g.remoteInProgress,
      finished:finished||meta.type==='movie'&&g.remoteWatched&&!g.remoteInProgress,lastActivity:g.last});
  }
  return rows;
}
