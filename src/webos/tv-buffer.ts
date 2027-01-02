import {isTizenStandalone} from './platform';

// Device-local media buffering preference; never part of profile sync or
// a system memory override. MB is decimal bytes, consistent with Hls.js.
export const tvBufferOptions=[16,30,48] as const;
export type TvBufferMb=typeof tvBufferOptions[number];
export const defaultTvBufferMb:TvBufferMb=30;
const key='hasimio-device:tv-media-buffer-mb';
export function readTvBufferMb():TvBufferMb{
  if(!isTizenStandalone)return defaultTvBufferMb;
  try{const value=Number(localStorage.getItem(key));if(tvBufferOptions.includes(value as TvBufferMb))return value as TvBufferMb;}catch{}
  return defaultTvBufferMb;
}
export function saveTvBufferMb(value:TvBufferMb):boolean{
  if(!isTizenStandalone||!tvBufferOptions.includes(value))return false;
  try{localStorage.setItem(key,String(value));return true;}catch{return false;}
}
// Used by the currently supported JS HLS player, as a target (Hls.js also
// guarantees a minimum buffered duration and loads complete segments).
// Not a hard process, video decoder, or browser MSE RAM ceiling.
export function tvHlsBufferLimits(mb=readTvBufferMb()){
  return {maxBufferSize:mb*1_000_000,maxBufferLength:mb===16?4:6,maxMaxBufferLength:mb===16?12:mb===30?15:20,backBufferLength:0,enableWorker:false};
}
// The separate future streaming engine must enforce this as a strict
// app-owned rolling compressed-byte cache budget, including in-flight data.
// This helper does not imply any currently active native engine/cache.
export function futureTvCacheBudgetBytes(){return readTvBufferMb()*1_000_000;}

type MemoryInfo={total?:number;available?:number};
export function readTvSystemMemory():MemoryInfo{
  if(!isTizenStandalone)return {};
  const api=(window as unknown as {tizen?:{systeminfo?:{getTotalMemory?:()=>number;getAvailableMemory?:()=>number}}}).tizen?.systeminfo;
  const sane=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1024**4?value:undefined;
  let total:number|undefined,available:number|undefined;
  try{const n=sane(api?.getTotalMemory?.());if(n!==undefined&&n>0)total=n;}catch{}
  try{const n=sane(api?.getAvailableMemory?.());if(n!==undefined&&(total===undefined||n<=total))available=n;}catch{}
  return {total,available};
}
export function formatTvMemory(bytes:number|undefined){
  if(bytes===undefined)return 'Not reported';
  return bytes>=1_000_000_000?(bytes/1_000_000_000).toFixed(2)+' GB':Math.round(bytes/1_000_000)+' MB';
}
