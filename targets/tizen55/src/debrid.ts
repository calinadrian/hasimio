import {forgetStreams} from './stream-cache';
import {deviceDebridStorageKey as storageKey} from './profile-storage';
import type {Stream} from './media';
import {isWebOS} from './webos/platform';

// A debrid account, as in Stremio's Torrentio setup: Torrentio then returns
// direct links from the service, and files it already holds play at once with
// no peers. The key stays on this device: it is not part of the synced
// extension list or settings, and goes only to Hasimio's own playback service.
export const debridProviders=[
  {id:'realdebrid',name:'Real-Debrid',keyPage:'real-debrid.com/apitoken'},
  {id:'alldebrid',name:'AllDebrid',keyPage:'alldebrid.com/apikeys'},
  {id:'premiumize',name:'Premiumize',keyPage:'premiumize.me/account'},
  {id:'debridlink',name:'Debrid-Link',keyPage:'debrid-link.com/webapp/apikey'},
  {id:'torbox',name:'TorBox',keyPage:'torbox.app/settings'},
  {id:'offcloud',name:'Offcloud',keyPage:'offcloud.com/#/account'},
] as const;
export type Debrid={provider:string;key:string};


export function validDebridKey(key:string){return /^[A-Za-z0-9._:@-]{8,200}$/.test(key.trim());}
export function savedDebrid(storage?:Pick<Storage,'getItem'>):Debrid|undefined{
  try{
    const value=JSON.parse((storage??localStorage).getItem(storageKey)??'null') as Debrid|null;
    return value&&debridProviders.some(provider=>provider.id===value.provider)&&typeof value.key==='string'&&validDebridKey(value.key)?value:undefined;
  }catch{return undefined;}
}
export function saveDebrid(value:Debrid|undefined){
  try{
    if(value)localStorage.setItem(storageKey,JSON.stringify({provider:value.provider,key:value.key.trim()}));
    else localStorage.removeItem(storageKey);
  }catch{return false;}
  // Sources found with the previous setting no longer apply.
  forgetStreams();
  if(typeof window!=='undefined')window.dispatchEvent(new Event('hasimio:debrid-change'));
  return true;
}
/**
 * The header Hasimio's playback service reads (server/stremio-sources.mjs
 * parseDebrid). Pass null for no account; omit it to use this device's one.
 */
export function debridHeaders(sourceUrl:string,account?:Debrid|null):Record<string,string>|undefined{
  // Only the built-in relative manifest is resolved against the configured
  // engine. Installed extensions can use the same path on another origin.
  if(sourceUrl!=='/api/extensions/torrentio/manifest.json')return undefined;
  const debrid=account===undefined?savedDebrid():account;
  return debrid?{'X-Hasimio-Debrid':`${debrid.provider}=${debrid.key}`}:undefined;
}
export function subscribeDebrid(listener:()=>void){
  const storage=(event:StorageEvent)=>{if(event.key===storageKey||event.key===null){forgetStreams();listener();}};
  window.addEventListener('hasimio:debrid-change',listener);window.addEventListener('storage',storage);
  return ()=>{window.removeEventListener('hasimio:debrid-change',listener);window.removeEventListener('storage',storage);};
}
export function debridSnapshot(){return JSON.stringify(savedDebrid()??null);}
export function debridName(debrid=savedDebrid()){return debridProviders.find(provider=>provider.id===debrid?.provider)?.name;}
/**
 * On the PC a debrid file plays through Hasimio Engine, like a torrent, so it
 * gets compatible audio: most are MKV with DD+, AC3 or DTS sound the desktop
 * player cannot decode. TV and Android play them directly, as they do torrent
 * files; other extensions' direct links always play as they are.
 */
export function playsThroughEngine(stream:Stream,desktop=!isWebOS&&import.meta.env.VITE_ANDROID!=='true'){
  return desktop&&!stream.infoHash&&!!stream.debrid&&!!stream.url;
}
/** The torrent behind a Torrentio debrid link, which names it after the key. */
export function debridInfoHash(url?:string){
  return /\/resolve\/[a-z]+\/[^/]+\/([a-f\d]{40})(?:\/|$)/i.exec(url??'')?.[1]?.toLowerCase();
}
