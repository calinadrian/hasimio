import type {Meta} from './media';
import type {ProgressMap} from './playback-progress';
import type {TraktCategory,CategoryMember} from './trakt-categories';

export type Mapping={kitsu:string;imdb:string;season:number;offset:number;movie:boolean};
type Title={ids:{imdb?:string;trakt?:number;tmdb?:number};title:string;year?:number;runtime?:number};
type Item={movie?:Title;show?:Title;episode?:{season:number;number:number;runtime?:number}};
type Watched={last_watched_at:string;plays?:number};
export type Snapshot={
  movies:({movie:Title}&Watched)[];
  shows:{show:Title;seasons:{number:number;episodes:({number:number}&Watched)[]}[]}[];
  playback:(Item&{progress:number;paused_at:string})[];
  watch:Item[];
  watchCounts?:{movies:number;shows:number};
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
// A single title resolver is shared by the sync planner and the audit. The
// report must never count a title as matched using a different identity rule.
function resolveTitle(item:Item,maps:Mapping[]){
  const obj=item.movie??item.show,id=obj?.ids?.imdb;
  if(!obj||!id||!imdb(id)||typeof obj.title!=='string'||!obj.title.trim())return;
  const type=item.movie?'movie':'series',key=type+':'+id;
  const links=maps.filter(m=>m.imdb===id&&m.movie===!!item.movie);
  const link=links.find(m=>m.movie||m.season===item.episode?.season)??(!item.episode?links[0]:undefined);
  const meta={type,id:link?.kitsu??id,name:obj.title,metadataPartial:true,releaseInfo:obj.year?.toString(),...(link?{category:'anime' as const}: {})};
  return {meta,key};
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
    const row=resolveTitle(item,maps);
    if(!row){skipped++;return;}
    titles.set(row.meta.type+':'+row.meta.id,row.meta);
    return row;
  }
  let watchlistVerified=true;
  for(const item of remote.watch){
    const row=title(item);
    if(row)remoteList.set(row.key,row.meta);else watchlistVerified=false;
  }
  const local=new Set(library.map(t=>listKey(t,maps)).filter((v):v is string=>!!v));
  const baseline=new Set(previous.watch);
  const add:string[]=[],remove:string[]=[],imported:Meta[]=[],drop=new Set<string>();
  // If Trakt returned a watchlist row we cannot identify, absence is no
  // longer trustworthy: it could be the same title with missing metadata.
  // Keep the earlier baseline and merge only positive, identifiable matches.
  // Do not add, remove or drop anything based on that uncertain absence.
  const watch=new Set<string>(watchlistVerified?[]:baseline);
  for(const k of new Set([...local,...remoteList.keys()])){
    if(remoteList.has(k)&&local.has(k)){watch.add(k);continue;}
    if(baseline.has(k)){
      if(watchlistVerified){if(local.has(k))drop.add(k);else remove.push(k);}
    }else{
      if(local.has(k)){if(!watchlistVerified)continue;add.push(k);}
      else imported.push(remoteList.get(k)!);
      watch.add(k);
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
  // Never interpret missing episode history as an empty list: doing so would
  // re-post local completions that Trakt may already know. No changes are
  // applied by Sync Now until this complete plan has been returned.
  const incomplete=()=>Error('Trakt returned incomplete season history. Nothing was synced; try again.');
  for(const r of remote.shows){
    if(!r?.show||!Array.isArray(r.seasons))throw incomplete();
    for(const s of r.seasons){
      if(!s||!Number.isSafeInteger(s.number)||s.number<0||!Array.isArray(s.episodes))throw incomplete();
      for(const e of s.episodes){
        if(!e||!Number.isSafeInteger(e.number)||e.number<1)throw incomplete();
        if(e.plays===0)continue;
        if((e.plays!==undefined&&(!Number.isSafeInteger(e.plays)||e.plays<0))||
           typeof e.last_watched_at!=='string'||!Number.isFinite(Date.parse(e.last_watched_at)))throw incomplete();
        record({show:r.show,episode:{season:s.number,number:e.number}},e.last_watched_at);
      }
    }
  }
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
  return {add,remove,imported,drop,keep:(t:Meta)=>!drop.has(listKey(t,maps)??''),titles:[...titles.values()],incoming,completed,paused,skipped,watchlistVerified,checkpoint:{watch:[...watch],sent}};
}


// Only aggregate counts leave the audit builder. No account data, title names,
// tokens or remote IDs are stored in the report or exposed to the UI.
export type AuditStream={rows:number;matched:number;existing:number;added:number;updated:number;notPresent:number;duplicates:number};
export type TraktAudit={
  checkedAt:number;watchlistVerified:boolean;
  source:{watchMovies:number;watchShows:number;watchUnknown:number;watchedMovies:number;watchedShows:number;watchedMovieRows:number;watchedShowRows:number;watchedEpisodes:number;episodeRows:number;playbackRows:number;unidentifiedMovies:number;unidentifiedShows:number;unidentifiedEpisodes:number;moviePlays:number|null;episodePlays:number|null};
  watchlist:AuditStream;movies:AuditStream;episodes:AuditStream;playback:AuditStream;
  destination:{saved:number;trackedTitles:number;progressRecords:number;confirmedSaved:number;confirmedProgress:number;representedWatchedShows:number};
  reasons:Record<string,number>;
};
type AuditState={library:Meta[];history:ProgressMap};
type AuditChanges={imported:Meta[];incoming:ProgressMap;remove:string[];watchlistVerified:boolean};
type AuditTarget={id:string;date:number;watched:boolean;runtime:number;showId?:string};
const emptyStream=(rows:number):AuditStream=>({rows,matched:0,existing:0,added:0,updated:0,notPresent:0,duplicates:0});
function rawTitleKey(title?:Title){
  if(!title)return;
  const ids=title.ids;
  if(Number.isSafeInteger(ids?.trakt)&&ids.trakt!>0)return 'trakt:'+ids.trakt;
  if(imdb(ids?.imdb))return 'imdb:'+ids.imdb;
  if(Number.isSafeInteger(ids?.tmdb)&&ids.tmdb!>0)return 'tmdb:'+ids.tmdb;
}
function mediaToken(media:Media){return JSON.stringify(media);}
// Check the state that can actually be read back from local profile storage;
// don't report the intended reconciliation plan as a successful import.
export function auditTrakt(remote:Snapshot,before:AuditState,after:AuditState,maps:Mapping[],changes:AuditChanges,checkedAt=Date.now()):TraktAudit{
  const watchlist=emptyStream(remote.watch.length),movies=emptyStream(remote.movies.length),episodes=emptyStream(0),playback=emptyStream(remote.playback.length);
  const reasons:Record<string,number>={};
  const issue=(reason:string)=>{reasons[reason]=(reasons[reason]??0)+1;};
  const lookup=(item:Item)=>{
    const obj=item.movie??item.show;
    if(!obj){issue('Unsupported or missing media type');return;}
    if(!imdb(obj.ids?.imdb)){issue('Missing or invalid IMDb ID');return;}
    if(typeof obj.title!=='string'||!obj.title.trim()){issue('Missing title');return;}
    return resolveTitle(item,maps);
  };
  const savedSet=(items:Meta[])=>new Set(items.map(item=>listKey(item,maps)).filter((id):id is string=>!!id));
  const previousSaved=savedSet(before.library),currentSaved=savedSet(after.library),honoredRemovals=new Set(changes.remove);
  const watchKeys=new Set<string>();
  for(const item of remote.watch){
    const row=lookup(item);if(!row)continue;
    if(watchKeys.has(row.key)){watchlist.duplicates++;continue;}
    watchKeys.add(row.key);
    if(currentSaved.has(row.key))watchlist[previousSaved.has(row.key)?'existing':'added']++;
    else{watchlist.notPresent++;issue(honoredRemovals.has(row.key)?'Local Watch Later removal honored':!changes.watchlistVerified?'Watch Later reconciliation deferred':'Watch Later match not found after sync');}
  }
  watchlist.matched=watchKeys.size;
  function progressIndex(history:ProgressMap){
    const result=new Map<string,ProgressMap[string]>();
    for(const [key,p] of Object.entries(history)){
      const media=identify(key,maps);if(!media||!p.completed&&!(p.position>0))continue;
      const token=mediaToken(media),old=result.get(token);
      if(!old||p.updatedAt>old.updatedAt)result.set(token,p);
    }
    return result;
  }
  const previousProgress=progressIndex(before.history),currentProgress=progressIndex(after.history);
  const representedShows=new Set<string>();
  function target(item:Item,date:string,pct:number,watched:boolean):AuditTarget|undefined{
    const at=Date.parse(date);
    if(!Number.isFinite(at)){issue('Missing or invalid watch/resume date');return;}
    if(!(pct>0&&pct<=100)||!watched&&pct===100){issue('Position outside supported resume range');return;}
    if(!item.movie&&!item.episode){issue('Unsupported or missing media type');return;}
    const row=lookup(item);if(!row)return;
    const e=item.episode,meta=row.meta,link=maps.find(m=>m.kitsu===meta.id);
    if(e&&(!Number.isSafeInteger(e.season)||e.season<0||!Number.isSafeInteger(e.number)||e.number<=0)){issue('Invalid season or episode number');return;}
    const number=e?e.number-(link?.offset??0):0;
    if(e&&number<=0){issue('Anime episode has no valid mapped offset');return;}
    const videoId=e?(link?meta.id+':'+number:meta.id+':'+e.season+':'+number):meta.id;
    const media=identify(meta.type+':'+videoId,maps);
    if(!media){issue('No compatible local title or episode mapping');return;}
    return {id:mediaToken(media),date:at,watched,runtime:e?.runtime||item.movie?.runtime||item.show?.runtime||0,showId:e?rawTitleKey(item.show):undefined};
  }
  function addTarget(table:Map<string,AuditTarget>,stream:AuditStream,t:AuditTarget|undefined){
    if(!t)return;
    const old=table.get(t.id);
    if(old)stream.duplicates++;
    if(!old||t.date>=old.date)table.set(t.id,t);
  }
  const movieTargets=new Map<string,AuditTarget>(),episodeTargets=new Map<string,AuditTarget>(),playbackTargets=new Map<string,AuditTarget>();
  const rawMovies=new Set<string>(),rawShows=new Set<string>(),rawEpisodes=new Set<string>();
  let unidentifiedMovies=0,unidentifiedShows=0,unidentifiedEpisodes=0;
  // Trakt's aggregate plays are informative, not individually imported. If a
  // count or identity is missing/conflicting, do not report an exact total.
  const moviePlays=new Map<string,number>(),episodePlays=new Map<string,number>();
  let moviesPlaysKnown=true,episodePlaysKnown=true;
  function capturePlays(table:Map<string,number>,id:string|undefined,plays:number|undefined){
    if(!id||!Number.isSafeInteger(plays)||plays!<0)return false;
    if(table.has(id)&&table.get(id)!==plays)return false;
    table.set(id,plays!);return true;
  }
  for(const r of remote.movies){
    const id=rawTitleKey(r.movie);if(id)rawMovies.add(id);else unidentifiedMovies++;
    if(!capturePlays(moviePlays,id,r.plays))moviesPlaysKnown=false;
    addTarget(movieTargets,movies,target({movie:r.movie},r.last_watched_at,100,true));
  }
  for(const r of remote.shows){
    const id=rawTitleKey(r.show);if(id)rawShows.add(id);else unidentifiedShows++;
    if(!r.seasons.some(s=>s.episodes.some(e=>e.plays!==0)))issue('Watched show has no played episode entries');
    for(const s of r.seasons)for(const e of s.episodes){
      episodes.rows++;
      if(!capturePlays(episodePlays,id?id+':'+s.number+':'+e.number:undefined,e.plays))episodePlaysKnown=false;
      if(e.plays===0){issue('Unplayed episode (ignored)');continue;}
      if(id)rawEpisodes.add(id+':'+s.number+':'+e.number);else unidentifiedEpisodes++;
      addTarget(episodeTargets,episodes,target({show:r.show,episode:{season:s.number,number:e.number}},e.last_watched_at,100,true));
    }
  }
  for(const r of remote.playback)addTarget(playbackTargets,playback,target(r,r.paused_at,r.progress,false));
  function compare(stream:AuditStream,table:Map<string,AuditTarget>){
    stream.matched=table.size;
    for(const t of table.values()){
      const old=previousProgress.get(t.id),stored=currentProgress.get(t.id);
      // A newer local playback state may replace the old Trakt completion;
      // acknowledge the record, not another historical play.
      const retained=(p:ProgressMap[string]|undefined)=>!!p&&(t.watched&&p.completed||p.updatedAt>=t.date);
      if(retained(stored)){
        if(t.showId&&t.watched)representedShows.add(t.showId);
        if(retained(old))stream.existing++;
        else if(old)stream.updated++;
        else stream.added++;
      }else{
        stream.notPresent++;
        if(!t.watched&&!(t.runtime>0)&&!(old&&old.duration>1))issue('Resume position missing a runtime');
        else issue('Matched progress not confirmed after sync');
      }
    }
  }
  compare(movies,movieTargets);compare(episodes,episodeTargets);compare(playback,playbackTargets);
  // Changes are counted once by the exact record that survived the save, even
  // when the same title/episode was fetched through more than one endpoint.
  const confirmedSaved=changes.imported.filter(m=>{const key=listKey(m,maps);return key&&!previousSaved.has(key)&&currentSaved.has(key);}).length;
  const confirmedProgress=Object.entries(changes.incoming).filter(([key,p])=>sameProgress(after.history[key],p)).length;
  const storedProgress=Object.entries(after.history).filter(([,p])=>p.completed||p.position>0);
  const watchMovies=remote.watchCounts?.movies??remote.watch.filter(r=>!!r.movie).length;
  const watchShows=remote.watchCounts?.shows??remote.watch.filter(r=>!r.movie&&!!r.show).length;
  const aggregate=(table:Map<string,number>,known:boolean)=>{const total=[...table.values()].reduce((a,b)=>a+b,0);return known&&Number.isSafeInteger(total)?total:null;};
  return {checkedAt,watchlistVerified:changes.watchlistVerified,source:{watchMovies,watchShows,watchUnknown:Math.max(0,remote.watch.length-watchMovies-watchShows),watchedMovies:rawMovies.size,watchedShows:rawShows.size,watchedMovieRows:remote.movies.length,watchedShowRows:remote.shows.length,watchedEpisodes:rawEpisodes.size,episodeRows:episodes.rows,playbackRows:remote.playback.length,unidentifiedMovies,unidentifiedShows,unidentifiedEpisodes,moviePlays:aggregate(moviePlays,moviesPlaysKnown),episodePlays:aggregate(episodePlays,episodePlaysKnown)},
    watchlist,movies,episodes,playback,destination:{saved:after.library.length,trackedTitles:new Set(storedProgress.map(([key,p])=>p.titleKey??key)).size,progressRecords:storedProgress.length,confirmedSaved,confirmedProgress,representedWatchedShows:representedShows.size},reasons};
}

function sameProgress(stored:ProgressMap[string]|undefined,p:ProgressMap[string]){
  return !!stored&&stored.updatedAt===p.updatedAt&&stored.completed===p.completed&&stored.position===p.position&&stored.duration===p.duration;
}
// Preserve acknowledged outgoing work, but never checkpoint a failed/evicted
// incoming write as if the local bookmark had actually survived. This also
// keeps a previous explicit local deletion from being overwritten by import.
export function verifiedTraktCheckpoint(next:Checkpoint,previous:Checkpoint,planned:[string,ProgressMap[string]][],persisted:ProgressMap):Checkpoint{
  const sent={...next.sent};
  for(const [key,p] of planned){
    if(sameProgress(persisted[key],p))continue;
    if(previous.sent?.[key]===undefined)delete sent[key];else sent[key]=previous.sent[key];
  }
  return {...next,sent};
}


// A fetched title without a playable identity/progress entry remains visible in
// Library using verified metadata only. It is an import-only category: never
// treat its entries as watchlist membership or as a completed playback event.
export function unmatchedTraktTitles(remote:Snapshot,state:AuditState,maps:Mapping[],previous:Checkpoint):TraktCategory{
  const saved=new Set(state.library.map(m=>listKey(m,maps)).filter((id):id is string=>!!id));
  const represented=new Set(saved);
  for(const [key,p] of Object.entries(state.history)){
    if(!p.completed&&!(p.position>0))continue;
    const media=identify(key,maps);
    if(media)represented.add((media.season===undefined?'movie':'series')+':'+media.id);
  }
  const removedLocally=new Set(previous.watch);
  const titles=new Map<string,Meta>(),members:CategoryMember[]=[],unresolved:string[]=[];
  type SourceObservation={id:string;type:'movie'|'series';watched?:boolean;inProgress?:boolean;watchLater?:boolean};
  const observed=new Map<string,SourceObservation>();
  const aliases=new Map<string,string|null>();let noCatalog=0;
  // When one endpoint supplied an IMDb ID and another omitted it, only reuse a
  // non-conflicting identity asserted by Trakt for that same type and Trakt ID.
  const allItems:Item[]=[...remote.watch,...remote.movies,...remote.shows,...remote.playback];
  for(const item of allItems){
    const obj=item.movie??item.show,type=item.movie?'movie':'series',id=obj?.ids?.imdb,tid=obj?.ids?.trakt;
    if(!imdb(id)||!Number.isSafeInteger(tid)||tid!<=0)continue;
    const key=type+':'+tid;
    if(!aliases.has(key))aliases.set(key,id!);else if(aliases.get(key)!==id)aliases.set(key,null);
  }
  function include(item:Item,signal:'watchLater'|'watched'|'inProgress'|undefined){
    const obj=item.movie??item.show,type=item.movie?'movie':'series';
    if(!obj||typeof obj.title!=='string'||!obj.title.trim()){
      // The exact missing records are counted; never invent their names.
      unresolved.push('Missing title or media identity');return;
    }
    const traktId=Number.isSafeInteger(obj.ids?.trakt)&&obj.ids.trakt!>0?obj.ids.trakt:undefined;
    const imdbId=imdb(obj.ids?.imdb)?obj.ids.imdb:traktId?aliases.get(type+':'+traktId)??undefined:undefined;
    const id=imdbId??(traktId?'trakt:'+type+':'+traktId:undefined);
    if(!id){unresolved.push('No compatible IMDb or Trakt ID');return;}
    const key=type+':'+id;
    if(represented.has(key)||signal==='watchLater'&&imdbId&&removedLocally.has(key)&&!saved.has(key))return;
    const existing=observed.get(key);
    if(existing){if(signal)existing[signal]=true;return;}
    const observation:SourceObservation={type,id};if(signal)observation[signal]=true;
    observed.set(key,observation);
    if(!imdbId)noCatalog++;
    titles.set(key,{type,id,name:obj.title,metadataPartial:true,releaseInfo:obj.year?.toString()});
    members.push({kind:type==='movie'?'movie':'show',titleId:id,...(traktId?{parentTrakt:traktId}:{})});
  }
  for(const item of remote.watch)include(item,'watchLater');
  for(const r of remote.movies)include(r,r.plays!==0?'watched':undefined);
  for(const r of remote.shows)include(r,r.seasons.some(s=>s.episodes.some(e=>e.plays!==0))?'watched':undefined);
  for(const r of remote.playback)include(r,r.progress>0&&r.progress<100?'inProgress':undefined);
  return {key:'coreUnmatched',name:'Unmatched Trakt titles',kind:'unmatched',source:'fixed',status:'verified',editable:false,
    rows:members.length+unresolved.length,titles:[...titles.values()],members,unmatched:noCatalog+unresolved.length,unresolved,observations:[...observed.values()]};
}
