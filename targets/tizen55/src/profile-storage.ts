import {storedJson,unpackText} from './compact-json';
import {isTizenStandalone} from './webos/platform';
export type Profile={id:string;name:string;color:number;createdAt:number};
const registryKey='hasimio:profiles:v1';
// Older Samsung builds used this device-wide account key before scoped profiles existed.
export const deviceDebridStorageKey='hasimio:debrid';
export const profileLimit=8;
let active:Profile|undefined;
let storageListenerAttached=false;
const validId=(value:unknown):value is string=>typeof value==='string'&&(value==='default'||/^[a-f\d]{32}$/.test(value));

export function profiles():Profile[]{return readProfiles(false);}
function readProfiles(editing:boolean):Profile[]{
  let text:string|null=null;
  try{text=localStorage.getItem(registryKey);}catch{
    // A temporary profile lets playback work with storage blocked. It must
    // never replace the actual list when a read fails during a profile edit.
    if(editing)throw Error('The saved profile list could not be read. Your saved data has been kept.');
    return [{id:'default',name:'My profile',color:0,createdAt:Date.now()}];
  }
  if(text===null){
    // The original profile keeps the existing keys in place: no copying large
    // sync documents, quota spikes, deletions or changes to its pairing identity.
    const initial=[{id:'default',name:'My profile',color:0,createdAt:Date.now()}];
    try{localStorage.setItem(registryKey,JSON.stringify(initial));}catch{/* Storage may be full or restricted. */}
    return initial;
  }
  let value:unknown;
  try{value=JSON.parse(text);}catch{throw Error('The saved profile list could not be read. Your saved data has been kept.');}
  if(!Array.isArray(value)||!value.length||value.length>profileLimit||value.some(item=>!item||!validId(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>32||!Number.isInteger(item.color)||item.color<0||item.color>5||!Number.isFinite(item.createdAt))||new Set(value.map(item=>item.id)).size!==value.length)throw Error('The saved profile list could not be read. Your saved data has been kept.');
  return value;
}
function save(value:Profile[]){write(registryKey,JSON.stringify(value));}
function nameFor(name:string,list:Profile[],except?:string){const value=name.trim();if(!value||value.length>32)throw Error('Enter a profile name with up to 32 characters.');if(list.some(profile=>profile.id!==except&&profile.name.toLowerCase()===value.toLowerCase()))throw Error('Choose a different profile name.');return value;}
export function createProfile(name:string,color:number){
  const list=readProfiles(true);if(list.length>=profileLimit)throw Error('You can have up to eight profiles on this device.');
  const profile={id:Array.from(crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join(''),name:nameFor(name,list),color:Math.max(0,Math.min(5,Math.floor(color))),createdAt:Date.now()};
  save([...list,profile]);return profile;
}
export function renameProfile(id:string,name:string,color:number){const list=readProfiles(true);if(!list.some(profile=>profile.id===id))throw Error('This profile is no longer available.');save(list.map(profile=>profile.id===id?{...profile,name:nameFor(name,list,id),color:Math.max(0,Math.min(5,Math.floor(color)))}:profile));}
export function removeProfile(id:string){
  const list=readProfiles(true);if(list.length<=1)throw Error('Keep at least one profile.');if(active)throw Error('Open the profile picker before removing a profile.');
  if(!list.some(profile=>profile.id===id))throw Error('This profile is no longer available.');
  const prefix='hasimio:profile:'+id+':',keys:string[]=[];
  for(let index=0;index<localStorage.length;index++){const key=localStorage.key(index);if(key&&(id==='default'?key.startsWith('hasimio:')&&key!==registryKey&&(!isTizenStandalone||key!==deviceDebridStorageKey)&&!key.startsWith('hasimio:profile:'):key.startsWith(prefix)))keys.push(key);}
  // Commit the profile list before clearing data. Another open tab must stop
  // syncing before the missing library can look like an intentional deletion.
  save(list.filter(profile=>profile.id!==id));
  const identity=(id==='default'?'hasimio:':prefix)+'sync:identity';
  if(keys.includes(identity))localStorage.removeItem(identity);
  for(const key of keys)if(key!==identity){localStorage.removeItem(key);unpacked.delete(key);}
}
export function currentProfile(){return active;}
// Switching profiles reloads the app. A lone profile opens directly, so the reload has to say
// when the picker was asked for; the address is the fallback where session storage is blocked.
const pickerKey='hasimio:profile-picker';
export function requestProfilePicker(){try{sessionStorage.setItem(pickerKey,'1');}catch{location.hash='profiles';}}
let pickerRequested:boolean|undefined;
export function profilePickerRequested(){
  if(pickerRequested!==undefined)return pickerRequested;
  pickerRequested=location.hash==='#profiles';
  if(pickerRequested)history.replaceState(null,'',location.pathname+location.search);
  try{if(sessionStorage.getItem(pickerKey)==='1'){pickerRequested=true;sessionStorage.removeItem(pickerKey);}}catch{/* The address fallback above still applies. */}
  return pickerRequested;
}
export function selectProfile(id:string){
  if(active&&active.id!==id)throw Error('Reopen the profile picker to switch profiles.');
  const profile=profiles().find(value=>value.id===id);if(!profile)throw Error('This profile is no longer available.');active=profile;
  if(!storageListenerAttached&&typeof window!=='undefined'){
    storageListenerAttached=true;
    window.addEventListener('storage',event=>{
      if(event.key!==registryKey&&event.key!==null)return;
      const currentId=active?.id;if(!currentId)return;
      try{if(!profiles().some(value=>value.id===currentId))location.reload();}catch{location.reload();}
    });
  }
}
export function storageKey(key:string){return !active||active.id==='default'?key:'hasimio:profile:'+active.id+':'+key.replace(/^hasimio:/,'');}
export function logicalStorageKey(key:string){return key.replace(/^hasimio:profile:[a-f\d]{32}:/,'hasimio:');}
// Large refetchable caches are rewritten as titles and tracks are discovered. Store them
// compactly. User data keeps its plain format until the browser reaches its storage quota.
export const disposableProfileKeys=['hasimio:progress-metadata:v1','hasimio:verified-tracks','hasimio:verified-tracks:v2','hasimio:home-rows:v1'];
const compressible=['hasimio:library','hasimio:watch-later','hasimio:playback-progress:v1','hasimio:addons',...disposableProfileKeys];
const isPacked=(text:string|null)=>!!text?.startsWith('gz1:');
const isFull=(error:unknown)=>['QuotaExceededError','NS_ERROR_DOM_QUOTA_REACHED'].includes((error as {name?:string})?.name??'');
function storedKeys(names:string[]){
  const keys:string[]=[];
  for(let index=0;index<localStorage.length;index++){const key=localStorage.key(index);if(key&&names.includes(logicalStorageKey(key)))keys.push(key);}
  return keys;
}
function pack(text:string){try{const packed=storedJson(JSON.parse(text));return packed.length<text.length?packed:text;}catch{return text;}}
function tryWrite(key:string,text:string){try{localStorage.setItem(key,text);return true;}catch(error){if(!isFull(error))throw error;return false;}}
function write(key:string,value:string){
  const name=logicalStorageKey(key),shrink=compressible.includes(name);
  const cached=disposableProfileKeys.includes(name);
  if(cached&&readKey(key)===value)return;
  const keepPacked=(shrink&&isPacked(localStorage.getItem(key)))||(cached&&value.length>=32768);
  if(tryWrite(key,keepPacked?pack(value):value))return;
  // Lossless first: compress what every profile already stores, then this value.
  for(const other of storedKeys(compressible)){
    if(other===key)continue;
    const text=localStorage.getItem(other)!;
    if(!isPacked(text)){const packed=pack(text);if(packed!==text)tryWrite(other,packed);}
  }
  const text=shrink?pack(value):value;
  if(tryWrite(key,text))return;
  // These caches can be fetched again. Library, progress and pairing are never removed to make room.
  for(const other of storedKeys(disposableProfileKeys))if(other!==key)localStorage.removeItem(other);
  if(tryWrite(key,text))return;
  throw Error('Hasimio has used all the storage this browser allows one site, so the newest changes could not be saved here. Removing a profile you no longer use on this device makes room.');
}
// Compressed values are read far more often than they change.
const unpacked=new Map<string,{raw:string;text:string}>();
function readKey(key:string){
  const raw=localStorage.getItem(key);
  if(!isPacked(raw)||!compressible.includes(logicalStorageKey(key))){unpacked.delete(key);return raw;}
  const known=unpacked.get(key);if(known?.raw===raw)return known!.text;
  let text;try{text=unpackText(raw!);}catch{return raw;}
  unpacked.set(key,{raw:raw!,text});return text;
}
export const profileStorage={
  getItem:(key:string)=>readKey(storageKey(key)),
  setItem:(key:string,value:string)=>write(storageKey(key),value),
  removeItem:(key:string)=>localStorage.removeItem(storageKey(key)),
};
