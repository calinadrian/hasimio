export const isWebOS = import.meta.env.VITE_WEBOS === 'true';
export const isTizen = import.meta.env.VITE_TIZEN === 'true';
export const isTizenStandalone=import.meta.env.VITE_TIZEN_STANDALONE==='true';
export const standaloneEngineOrigin='https://hasimio-tv.invalid';
// User-selected direct sources must be HTTPS, without URL credentials or obvious
// private network addresses. Do not silently route them through another host.
export function standaloneHttpsUrl(input:unknown):string|undefined{
  if(typeof input!=='string')return;
  try{const u=new URL(input),h=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||h==='localhost'||h.endsWith('.localhost')||h.endsWith('.local')||h.startsWith('[')||h.startsWith('127.')||h.startsWith('10.')||h.startsWith('0.')||h.startsWith('169.254.')||h.startsWith('192.168.')||(h.startsWith('172.')&&Number(h.split('.')[1])>=16&&Number(h.split('.')[1])<=31)||(h.startsWith('100.')&&Number(h.split('.')[1])>=64&&Number(h.split('.')[1])<=127))return;return u.href;}catch{return;}
}
declare global {
  interface Window {hasimioPlayer?:{play:(kind:'peer'|'mp4'|'clip'|'lookup',budget:16|30|48,value:string,resume?:number,subtitleVideo?:string,subtitleLanguage?:string)=>string|undefined;take:()=>{nonce:string;result:string}|undefined}}
}
export function peerMode(){
  try{return isTizenStandalone&&!!window.hasimioPlayer&&localStorage.getItem('hasimio-device:single-play-peer-v2')==='1';}catch{return false;}
}
export const peerAddon=(url:string)=>/^\/api\/extensions\/(yts|eztv|piratebay|torrentdownloads|comet|torrentclaw)\/manifest\.json$/.test(url);
export function standaloneAddonAvailable(url:string){
  return !isTizenStandalone||(peerMode()&&peerAddon(url))||url.startsWith('builtin:')||url==='/api/extensions/titles/manifest.json'||url==='/api/extensions/torrentio/manifest.json'||!!standaloneHttpsUrl(url);
}

export const tvVideoBufferBytes = 16 * 1024 * 1024;
export const tvCatalogPageSize = 30;

export type PalmBridge = {onservicecallback:(response:string)=>void;call:(url:string,payload:string)=>void;cancel?:()=>void};
export function bridge():PalmBridge|undefined {
  const Constructor=(window as unknown as {PalmServiceBridge?:new()=>PalmBridge}).PalmServiceBridge;
  return Constructor?new Constructor():undefined;
}

export function mediaCommand(method:string,parameters:Record<string,unknown>):Promise<void>{
  return new Promise((resolve,reject)=>{
    const connection=bridge();
    if(!connection){reject(Error('Native TV controls are unavailable.'));return;}
    connection.onservicecallback=text=>{try{const result=JSON.parse(text);if(result.returnValue===false)reject(Error('The TV could not switch this track. Try another source.'));else resolve();}catch{reject(Error('The TV did not respond.'));}};
    connection.call('luna://com.webos.media/'+method,JSON.stringify(parameters));
  });
}




