import {safeHttp,type Stream} from './media';
import {usableSource} from './stream-options';
import {verifiedTracks} from './playback-tracks';

export type PlaybackAttempt={stream:Stream;kind:'automatic'|'fallback'|'manual'|'started';tried?:string[];videoId?:string;attemptId?:symbol;failed?:boolean;sourceCount?:number};
export const MAX_AUTO_SOURCES=3;
export function canSwitchSource(attempt:PlaybackAttempt){
  return (attempt.kind==='automatic'||attempt.kind==='fallback')&&(attempt.sourceCount??1)<MAX_AUTO_SOURCES;
}
// switched: an earlier source failed and this one replaced it.
export type PlaybackStartup={started:()=>void;failed:()=>void;retrying?:()=>void;switched?:boolean;waitingForAlternatives?:boolean};

export function beginPlayback(stream:Stream,kind:'automatic'|'manual',videoId:string):PlaybackAttempt{
  return {stream,kind,videoId,attemptId:Symbol(),sourceCount:1};
}

export function playbackStartupEvent(current:PlaybackAttempt|undefined,attemptId:symbol,event:'started'|'failed'|'retrying'){
  if(!current||current.attemptId!==attemptId||current.kind==='started')return current;
  if(event==='started')return {...current,kind:'started' as const,failed:false};
  const failed=event==='failed';
  return !!current.failed===failed?current:{...current,failed};
}
export function playbackSourceKey(stream:Stream){
  if(stream.infoHash)return JSON.stringify([stream.infoHash.toLowerCase(),stream.fileIdx??null]);
  const href=safeHttp(stream.url);
  if(!href)return undefined;
  const url=new URL(href);
  // A fragment never identifies a different HTTP resource.
  url.hash='';
  return url.href;
}

// An unresolved pack request identifies only that request, never every file
// in the torrent. An inspection/engine result scoped to this episode may
// positively identify the file used by automatic selection.
function sourceKeys(stream:Stream,videoId?:string){
  const key=playbackSourceKey(stream);
  if(!key)return [];
  const actual=stream.infoHash&&stream.fileIdx==null&&videoId?verifiedTracks(stream,videoId)?.fileIndex:undefined;
  return typeof actual==='number'&&Number.isSafeInteger(actual)&&actual>=0
    ?[key,JSON.stringify([stream.infoHash!.toLowerCase(),actual])]:[key];
}

// A reported zero-seeder count is imperfect and a few such sources can still
// be useful. Never auto-start an uncached debrid link that requires a download.
const uncertainSource=(stream:Stream)=>!!stream.infoHash&&stream.debrid!=='uncached'&&!usableSource(stream);
function attemptedKeys(attempt:PlaybackAttempt){return [...new Set([...(attempt.tried??[]),...sourceKeys(attempt.stream,attempt.videoId)])];}
// Save zero-seeder guesses for when every provider has finished answering.
export function nextRecoveryCandidate(attempt:PlaybackAttempt,ranked:Stream[],allowUncertain=true){
  if(!canSwitchSource(attempt))return undefined;
  const tried=new Set(attemptedKeys(attempt));
  const untried=(stream:Stream)=>{const keys=sourceKeys(stream,attempt.videoId);return keys.length>0&&keys.every(key=>!tried.has(key));};
  return ranked.find(stream=>usableSource(stream)&&untried(stream))??
    (allowUncertain?ranked.find(stream=>uncertainSource(stream)&&untried(stream)):undefined);
}

// Providers sometimes list the same file under different names. Skip aliases
// and never change a source once playback has begun.
export function recoverPlayback(attempt:PlaybackAttempt,ranked:Stream[],allowUncertain=true):PlaybackAttempt{
  const next=nextRecoveryCandidate(attempt,ranked,allowUncertain);
  return next?{...attempt,stream:next,kind:'fallback',tried:attemptedKeys(attempt),attemptId:Symbol(),failed:false,
    sourceCount:(attempt.sourceCount??1)+1}:attempt;
}
// How long a queued episode keeps collecting sources after the first playable one appears.
export const QUICK_PLAY_GRACE_MS=2500;
export const LIVE_SEEDER_WAIT_MS=6000;
export type SeederWait={id:string;at:number};
/** Independent bound on tracker waiting, even if no playable source ever arrives. */
export function seederWaitBudget(previous:SeederWait|undefined,videoId:string,now=Date.now()){
  const state=previous?.id===videoId?previous:{id:videoId,at:now};
  return {state,remainingMs:Math.max(0,LIVE_SEEDER_WAIT_MS-(now-state.at))};
}

export type QuickPlayDecision={action:'play'}|{action:'none'}|{action:'wait';retryInMs?:number};

// A queued episode (next, previous, auto-advance) should not wait for every extension:
// one unreachable source would hold each episode change until its timeout. It starts once
// a source that can actually play has been known for a short while, so faster sources
// answering together still compete, and falls back to whatever is left when the search ends.
export function quickPlayDecision({loading,found,usable,waitedMs,graceMs=QUICK_PLAY_GRACE_MS}:{loading:boolean;found:boolean;usable:boolean;waitedMs:number;graceMs?:number}):QuickPlayDecision {
  if(!loading)return found?{action:'play'}:{action:'none'};
  if(!usable)return {action:'wait'};
  return waitedMs>=graceMs?{action:'play'}:{action:'wait',retryInMs:Math.max(0,graceMs-waitedMs)};
}
