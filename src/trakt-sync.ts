import type {Meta} from './media';
import type {ProgressMap} from './playback-progress';

export type Mapping={kitsu:string;imdb:string;season:number;offset:number;movie:boolean};
type Title={ids:{imdb?:string};title:string;year?:number;runtime?:number};
type Item={movie?:Title;show?:Title;episode?:{season:number;number:number;runtime?:number}};
type Watched={last_watched_at:string};
export type Snapshot={
  movies:({movie:Title}&Watched)[];
  shows:{show:Title;seasons:{number:number;episodes:({number:number}&Watched)[]}[]}[];
  playback:(Item&{progress:number;paused_at:string})[];
  watch:Item[];
};
export type Checkpoint={watch?:string[];sent?:Record<string,number>};
export type Media={id:string;season?:number;episode?:number};
const imdb=(s?:string)=>!!s&&/^tt\d+$/.test(s);
export function identify(key:string,maps:Mapping[]):Media|undefined{
  const movie=/^movie:(tt\d+)$/.exec(key);
  if(movie)return {id:movie[1]};
  const ep=/^series:(tt\d+):(\d+):(\d+)$/.exec(key);
  if(ep&&+ep[3]>0)return {id:ep[1],season:+ep[2],episode:+ep[3]};
  for(const m of maps){
    if(m.movie&&key==='movie:'+m.kitsu)return {id:m.imdb};
    const prefix='series:'+m.kitsu+':';
    if(m.movie||!key.startsWith(prefix))continue;
    const number=key.slice(prefix.length);
    if(/^\d+$/.test(number)&&+number>0&&+number+m.offset>0)return {id:m.imdb,season:m.season,episode:+number+m.offset};
  }
}
function listKey(t:Meta,maps:Mapping[]){
  const id=imdb(t.id)?t.id:maps.find(m=>m.kitsu===t.id&&m.movie===(t.type==='movie'))?.imdb;
  return id&&['movie','series'].includes(t.type)?t.type+':'+id:undefined;
}
export function listPayload(keys:string[]){
  const ids=(type:string)=>keys.filter(k=>k.startsWith(type+':')).map(k=>({ids:{imdb:k.split(':')[1]}}));
  return {movies:ids('movie'),shows:ids('series')};
}
export function historyPayload(items:{media:Media;at:number}[]){
  const movies=[],shows=[];
  for(const {media:m,at} of items){
    const ids={imdb:m.id},watched_at=new Date(at).toISOString();
    if(m.season==null)movies.push({ids,watched_at});
    else shows.push({ids,seasons:[{number:m.season,episodes:[{number:m.episode,watched_at}]}]});
  }
  return {movies,shows};
}
export function reconcile(remote:Snapshot,library:Meta[],history:ProgressMap,maps:Mapping[],previous:Checkpoint,active?:string){
  const incoming:ProgressMap={},titles=new Map<string,Meta>(),remoteList=new Map<string,Meta>();
  const seen=new Set<string>(),sent:Record<string,number>={};
  // A mapped Kitsu title and its IMDb entry represent one Trakt recording.
  const preferred=new Map<string,string>();
  for(const [key,p] of Object.entries(history)){
    const media=identify(key,maps);
    if(!media)continue;
    const token=JSON.stringify(media),old=preferred.get(token);
    if(!old||history[old].updatedAt<p.updatedAt)preferred.set(token,key);
  }
  let skipped=0;
  function title(item:Item){
    const obj=item.movie??item.show,id=obj?.ids?.imdb;
    if(!obj||!id||!imdb(id)||!obj.title){skipped++;return;}
    const type=item.movie?'movie':'series',key=type+':'+id;
    const links=maps.filter(m=>m.imdb===id&&m.movie===!!item.movie);
    const link=links.find(m=>m.movie||m.season===item.episode?.season)??(!item.episode?links[0]:undefined);
    const meta={type,id:link?.kitsu??id,name:obj.title,metadataPartial:true,releaseInfo:obj.year?.toString(),...(link?{category:'anime' as const}: {})};
    titles.set(type+':'+meta.id,meta);
    return {meta,key};
  }
  for(const item of remote.watch){
    const row=title(item);if(row)remoteList.set(row.key,row.meta);
  }
  const local=new Set(library.map(t=>listKey(t,maps)).filter((v):v is string=>!!v));
  const baseline=new Set(previous.watch);
  const add:string[]=[],remove:string[]=[],imported:Meta[]=[],drop=new Set<string>(),watch:string[]=[];
  for(const k of new Set([...local,...remoteList.keys()])){
    if(remoteList.has(k)&&local.has(k)){watch.push(k);continue;}
    if(baseline.has(k)){
      if(local.has(k))drop.add(k);else remove.push(k);
    }else{
      if(local.has(k))add.push(k);else imported.push(remoteList.get(k)!);
      watch.push(k);
    }
  }
  function record(item:Item,date:string,percent=100){
    const updatedAt=Date.parse(date);
    if(!Number.isFinite(updatedAt)||!(percent>0&&percent<=100)||(!item.movie&&!item.episode))return;
    const row=title(item);if(!row)return;
    const {meta}=row,e=item.episode;
    const link=maps.find(m=>m.kitsu===meta.id);
    if(e&&(!Number.isInteger(e.season)||!Number.isInteger(e.number)||e.number<=0))return;
    const number=e?e.number-(link?.offset??0):0;
    if(e&&number<=0){skipped++;return;}
    const videoId=e?(link?meta.id+':'+number:meta.id+':'+e.season+':'+number):meta.id;
    const titleKey=meta.type+':'+meta.id,key=meta.type+':'+videoId,old=history[key];
    const token=JSON.stringify(identify(key,maps));
    const alias=preferred.get(token);
    if(alias&&alias!==key){
      if(percent===100)seen.add(alias);
      if(active===alias||history[alias].updatedAt>=updatedAt)return;
      preferred.set(token,key);
    }
    if(percent===100)seen.add(key);
    const runtime=e?.runtime||item.movie?.runtime||item.show?.runtime;
    const duration=old?.duration&&old.duration>1?old.duration:runtime&&runtime>0?runtime*60:1;
    if(percent<100&&duration===1){skipped++;return;}
    if(old?.completed&&percent===100)return;
    if(active===key||updatedAt<=Math.max(old?.updatedAt??0,incoming[key]?.updatedAt??0,previous.sent?.[key]??0))return;
    incoming[key]={titleKey,videoId,episodeLabel:e?'S'+e.season+' E'+e.number:undefined,completed:percent===100,
      position:duration*percent/100,duration,updatedAt,manual:duration===1};
  }
  for(const r of remote.movies)record({movie:r.movie},r.last_watched_at);
  for(const r of remote.shows)for(const s of r.seasons)for(const e of s.episodes)
    record({show:r.show,episode:{season:s.number,number:e.number}},e.last_watched_at);
  for(const r of remote.playback)if(r.progress<100)record(r,r.paused_at,r.progress);
  const completed:{media:Media;at:number}[]=[],paused:(Media&{progress:number})[]=[];
  const posted=new Set<string>();
  for(const [key,p] of Object.entries(history)){
    if(incoming[key]||p.position<=0)continue;
    const media=identify(key,maps);
    if(!media){skipped++;continue;}
    if(previous.sent?.[key]===p.updatedAt||seen.has(key)&&p.completed){sent[key]=p.updatedAt;continue;}
    if(active&&!p.completed)continue;
    const identity=JSON.stringify(media);
    if(posted.has(identity)||preferred.get(identity)!==key)continue;
    posted.add(identity);
    if(p.completed)completed.push({media,at:p.updatedAt});
    else if(p.position>=0.01*p.duration&&p.position<p.duration&&paused.length<10)paused.push({...media,progress:100*p.position/p.duration});
    else continue;
    sent[key]=p.updatedAt;
  }
  for(const [key,p] of Object.entries(incoming))sent[key]=p.updatedAt;
  return {add,remove,imported,drop,keep:(t:Meta)=>!drop.has(listKey(t,maps)??''),titles:[...titles.values()],incoming,completed,paused,skipped,checkpoint:{watch,sent}};
}
