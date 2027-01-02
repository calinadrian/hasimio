import type {Stream} from './media';
import {detectDynamicRange} from '../shared/stream-info.mjs';
import {describeStream,formatSize} from './stream-options';

export function playbackTime(seconds:number){
  if(!Number.isFinite(seconds)||seconds<0)return '--:--';
  const value=Math.floor(seconds),hours=Math.floor(value/3600),minutes=Math.floor(value%3600/60),remaining=String(value%60).padStart(2,'0');
  return hours?`${hours}:${String(minutes).padStart(2,'0')}:${remaining}`:`${minutes}:${remaining}`;
}
// A later range after a seek is not a continuous buffer at the playhead.
export function bufferedUntil(ranges:TimeRanges,position:number){
  for(let i=0;i<ranges.length;i++){
    if(ranges.start(i)<=position+0.05&&ranges.end(i)>=position)return ranges.end(i);
  }
  return position;
}
export function seekPosition(target:number,start:number,end:number){
  return Number.isFinite(target)&&Number.isFinite(start)&&Number.isFinite(end)&&end>start?Math.max(start,Math.min(end,target)):undefined;
}

// How often the playing position is saved, and uploaded when sync is on. Pausing, seeking, finishing
// and leaving the player save at once, so only a crash can lose up to this much.
export const PROGRESS_SAVE_INTERVAL=10000;

// Keep prepared movies near the playhead and preserve their position while paused.
export const preparedHlsConfig={startPosition:0,lowLatencyMode:false,maxBufferLength:20,maxMaxBufferLength:30,backBufferLength:30,liveSyncDurationCount:Number.MAX_SAFE_INTEGER,liveMaxLatencyDurationCount:Infinity,maxLiveSyncPlaybackRate:1};
export function timelineDuration(mediaDuration:number,hint?:number,seekableEnd=0){
  if(hint!==undefined&&Number.isFinite(hint)&&hint>0)return hint;
  return Number.isFinite(mediaDuration)&&mediaDuration>0?mediaDuration:Number.isFinite(seekableEnd)?seekableEnd:0;
}

// Torrent status is polled quickly while playback is still being prepared, so start-up and
// seeks are not held back by the poll interval. A stream that stays unprepared (no peers)
// falls back to the relaxed pace instead of polling quickly forever.
export const POLL_FAILURE_LIMIT=4;
export function torrentPollDelay(preparing:boolean,elapsedMs:number,fast=400,slow=1500){
  return preparing&&elapsedMs<60000?fast:slow;
}
export function episodeHeading(label?:string,title?:string){
  const code=label?.trim(),name=title?.trim();
  if(code&&name&&name.toLowerCase()!==code.toLowerCase())return `${code} · ${name}`;
  return code||name||undefined;
}
export function videoQualityFromDimensions(width?:number,height?:number){
  if(!width||!height||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return undefined;
  const maxDim=Math.max(width,height);
  if(maxDim>=3600||height>=2000)return '4K';
  if(maxDim>=2400||height>=1350)return '2K';
  if(maxDim>=1800||height>=1000)return '1080p';
  if(maxDim>=1200||height>=680)return '720p';
  return 'SD';
}
export type PlayerSourceInfo={tags:string[];detail?:string};
export function playerSourceInfo(stream:Stream,options?:{title?:string;filename?:string;sizeBytes?:number;videoWidth?:number;videoHeight?:number}):PlayerSourceInfo|undefined{
  const merged:Stream={
    ...stream,
    ...(options?.filename&&!stream.filename?{filename:options.filename}:{}),
    ...(options?.sizeBytes!==undefined&&stream.sizeBytes===undefined?{sizeBytes:options.sizeBytes}:{}),
  };
  const described=describeStream(merged);
  const text=`${merged.name??''}\n${merged.title??''}\n${merged.filename??''}\n${options?.filename??''}`;
  const rawProvider=stream.provider?.trim()||stream.name?.split('\n')[0]?.replace(/\s*[·|]\s*(720p|1080p|2k|4k|sd|torrent)\s*$/i,'').trim();
  const provider=rawProvider&&rawProvider.toLowerCase()!=='video source'?rawProvider:undefined;
  const quality=described.quality!=='Other'?described.quality:videoQualityFromDimensions(options?.videoWidth,options?.videoHeight);
  const hdr=detectDynamicRange(text);
  const size=described.sizeBytes&&described.sizeBytes>0?formatSize(described.sizeBytes):undefined;
  const tags:string[]=[];
  const seen=new Set<string>();
  for(const part of [provider,quality,described.release,hdr,described.codec,size]){
    const clean=part?.trim();
    if(!clean)continue;
    const key=clean.toLowerCase();
    if(seen.has(key))continue;
    seen.add(key);
    tags.push(clean);
  }
  const titleFirstLine=stream.title?.split('\n')[0]?.trim()||'';
  const safeTitleLine=titleFirstLine&&!/[👤💾⚙️]/.test(titleFirstLine)?titleFirstLine:'';
  const rawFile=(options?.filename||stream.filename||safeTitleLine).trim();
  const baseFile=rawFile?rawFile.split(/[\\/]/).pop()?.trim()||'':'';
  const ignored=new Set(['source details','video',options?.title?.trim().toLowerCase(),provider?.toLowerCase(),stream.name?.trim().toLowerCase()].filter((v):v is string=>!!v));
  const detail=baseFile&&!ignored.has(baseFile.toLowerCase())?baseFile:undefined;
  if(!tags.length&&!detail)return undefined;
  return {tags,detail};
}
