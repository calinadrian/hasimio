import {profileStorage} from './profile-storage';
import {readStoredJson} from './compact-json';
import {type Meta,type Addon,validateManifest} from './media';
import {playbackHistory,progressForSync,removalLifetime,dropLivePosition,bookmarkOverflow,validProgress,hiddenKey,type PlaybackProgress} from './playback-progress';
import {validSetting,settingsKey} from './preferences';
import {builtinSourceUrls} from './catalogs';

export type SyncRecord={stamp:number;device:string;value:unknown|null};
export type SyncDocument={v:1;records:Record<string,SyncRecord>};
export const emptyDocument=():SyncDocument=>({v:1,records:{}});
const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
function title(value:unknown):value is Meta{return plain(value)&&typeof value.id==='string'&&value.id.length<=300&&typeof value.type==='string'&&value.type.length<=80&&typeof value.name==='string'&&value.name.length<=500;}
function source(value:unknown):value is Addon{
  if(!plain(value)||typeof value.url!=='string'||typeof value.enabled!=='boolean')return false;
  if(!builtinSourceUrls.includes(value.url)){try{const url=new URL(value.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return false;}catch{return false;}}
  try{validateManifest(value.manifest);return true;}catch{return false;}
}
// Values this version understands. Other records stay in the document untouched,
// so data synced by a newer app version survives on older devices.
function validValue(key:string,value:unknown){
  if(key.startsWith('library:'))return title(value)&&key==='library:'+value.type+':'+value.id;
  if(key.startsWith('watchlater:'))return title(value)&&key==='watchlater:'+value.type+':'+value.id;
  if(key.startsWith('addon:'))return source(value)&&key==='addon:'+value.manifest.id;
  if(key.startsWith('progress:'))return validProgress(value);
  if(key.startsWith('setting:'))return validSetting(key.slice(8),value);
  // A title removed from Continue watching, with its newest playback time when removed.
  if(key.startsWith('hidden:'))return typeof value==='number'&&Number.isFinite(value)&&value>=0&&key.length<=310;
  return false;
}
export function validDocument(value:unknown):SyncDocument{
  if(typeof value==='string')value=readStoredJson<unknown>(value);
  if(!plain(value)||value.v!==1||!plain(value.records)||Object.keys(value.records).length>50000)throw Error('Invalid sync data.');
  const records:Record<string,SyncRecord>={};
  for(const [key,item] of Object.entries(value.records)){
    if(!plain(item)||!Number.isSafeInteger(item.stamp)||Number(item.stamp)<0||typeof item.device!=='string'||!/^[a-f\d]{32}$/.test(item.device)||key.length>800||item.value===undefined)throw Error('Invalid sync record.');
    records[key]={stamp:Number(item.stamp),device:item.device,value:item.value};
  }
  return {v:1,records};
}
const newer=(item:SyncRecord,old:SyncRecord)=>item.stamp>old.stamp||(item.stamp===old.stamp&&item.device>old.device);
export function mergeDocuments(a:SyncDocument,b:SyncDocument):SyncDocument{
  const records={...a.records};for(const [key,item] of Object.entries(b.records)){const old=records[key];if(!old||newer(item,old))records[key]=item;}return {v:1,records};
}
// Version 0.1.84 immediately discards null progress records. A third completion
// state is invisible to its bookmark reader (which requires a boolean) and is
// retained by its compactor, so an offline older peer cannot resurrect Undo.
const removedProgress={completed:'removed'} as const;
const isRemovedProgress=(value:unknown)=>plain(value)&&value.completed==='removed';
// Removals older than this may reappear from a device that stayed offline longer.
export function compactDocument(document:SyncDocument,clock=Date.now()):SyncDocument{
  const records:SyncDocument['records']={};
  const bookmarks:[string,PlaybackProgress][]=[];
  for(const [key,original] of Object.entries(document.records)){
    // A legacy Watch later item also appears in Library. Propagate its removal
    // to the old key, or that key would immediately restore it on every device.
    const library=key.startsWith('watchlater:')?document.records['library:'+key.slice('watchlater:'.length)]:undefined;
    const record=library?.value===null&&newer(library,original)?library:original;
    const removed=record.value===null||(key.startsWith('progress:')&&isRemovedProgress(record.value));
    if(removed&&record.stamp<=clock-removalLifetime)continue;
    records[key]=record;
    if(key.startsWith('progress:')&&validProgress(record.value)&&!record.value.completed)bookmarks.push([key,record.value]);
  }
  // Two devices may each have room for their resets but exceed the cap when merged.
  for(const [key,p] of bookmarkOverflow(bookmarks)){
    const record=records[key];
    if(p.position===0&&record.stamp>clock-removalLifetime)records[key]={...record,value:removedProgress};
    else delete records[key];
  }
  return {v:1,records};
}
export function sameDocument(a:SyncDocument,b:SyncDocument){const keys=Object.keys(a.records);return keys.length===Object.keys(b.records).length&&keys.every(key=>{const left=a.records[key],right=b.records[key];return right&&left.stamp===right.stamp&&left.device===right.device&&JSON.stringify(left.value)===JSON.stringify(right.value);});}
export function documentValues(document:SyncDocument):Record<string,unknown>{return Object.fromEntries(Object.entries(document.records).filter(([key,record])=>record.value!==null&&validValue(key,record.value)).map(([key,record])=>[key,record.value]));}
// Only an absent store is empty. A read failure must never become a list of
// removals that propagates to every other device on the next transfer.
function read(key:string,fallback:unknown){
  try{
    const text=profileStorage.getItem(key);
    if(text===null)return fallback;
    const data=JSON.parse(text);
    if(Array.isArray(fallback)?Array.isArray(data):plain(data))return data;
  }catch{/* Report both unreadable and malformed data here. */}
  throw Error('Could not read saved data on this device. Check device storage, then try Sync now.');
}
const titleSyncFields=['id','type','name','poster','background','releaseInfo','category','sourceUrl'] as const;
const slimTitle=(meta:Meta)=>Object.fromEntries(titleSyncFields.filter(key=>meta[key]!==undefined).map(key=>[key,meta[key]]));
export function localValues():Record<string,unknown>{
  const values:Record<string,unknown>={};const library=read('hasimio:library',[]),addons=read('hasimio:addons',[]),settings=read(settingsKey,{});
  for(const meta of Array.isArray(library)?library:[])if(title(meta)){
    // Sync membership and identity; provider metadata refreshes independently.
    values['library:'+meta.type+':'+meta.id]=slimTitle(meta);
  }
  for(const addon of Array.isArray(addons)?addons:[])if(source(addon))values['addon:'+addon.manifest.id]=addon;
  for(const [key,value] of Object.entries(progressForSync()))values['progress:'+key]=typeof value==='number'?removedProgress:value;
  if(plain(settings))for(const [key,value] of Object.entries(settings))if(validSetting(key,value))values['setting:'+key]=value;
  for(const [key,value] of Object.entries(read(hiddenKey,{})))if(Number.isFinite(value))values['hidden:'+key]=value;
  return values;
}
export function captureChanges(document:SyncDocument,device:string,previous:Record<string,unknown>,current:Record<string,unknown>,clock=Date.now()):SyncDocument{
  let stamp=Math.max(clock,...Object.values(document.records).map(r=>r.stamp),0);const records={...document.records};
  for(const key of new Set([...Object.keys(previous),...Object.keys(current)])){
    if((key.startsWith('library:')||key.startsWith('watchlater:'))&&previous[key]&&current[key])continue;
    if(key.startsWith('progress:')){
      // An absent entry can be a bookmark evicted from a full device. Only a
      // stored, explicit Undo may delete progress.
      if(current[key]===undefined)continue;
      if(isRemovedProgress(current[key])&&isRemovedProgress(records[key]?.value))continue;
    }
    if(JSON.stringify(previous[key])!==JSON.stringify(current[key])){
      records[key]={stamp:++stamp,device,value:current[key]??null};
    }
  }
  return {v:1,records};
}
// Rewriting a store that already holds these values only wears the disk: a sync during playback changes one bookmark.
function sameValues(stored:unknown,values:Record<string,unknown>){if(!plain(stored))return false;const keys=Object.keys(values);return keys.length===Object.keys(stored).length&&keys.every(key=>key in stored&&JSON.stringify(stored[key])===JSON.stringify(values[key]));}
function sameEntries(text:string|null,values:Record<string,unknown>){try{return sameValues(JSON.parse(text??'null'),values);}catch{return false;}}
function store(key:string,value:unknown,same=(text:string|null)=>text===JSON.stringify(value)){if(!same(profileStorage.getItem(key)))profileStorage.setItem(key,JSON.stringify(value));}
export function applyDocument(document:SyncDocument){
  const existing=read('hasimio:library',[]) as Meta[];const metadata=new Map((Array.isArray(existing)?existing:[]).filter(title).map(meta=>[meta.type+':'+meta.id,meta]));
  const saved=new Map<string,Meta>(),addons:Addon[]=[],progress:Record<string,unknown>={},settings:Record<string,unknown>={},hidden:Record<string,unknown>={};
  for(const [key,record] of Object.entries(document.records)){
    if(record.value===null||!validValue(key,record.value))continue;
    if(key.startsWith('library:')){const value=record.value as Meta,id=value.type+':'+value.id;saved.set(id,{...metadata.get(id),...value});}
    // Fold any legacy 0.1.117 watchlater: records into the unified library list so nothing synced earlier is lost.
    else if(key.startsWith('watchlater:')){const value=record.value as Meta,id=value.type+':'+value.id;if(!saved.has(id))saved.set(id,{...metadata.get(id),...value});}
    else if(key.startsWith('addon:'))addons.push(record.value as Addon);
    else if(key.startsWith('progress:'))progress[key.slice(9)]=record.value;
    else if(key.startsWith('setting:'))settings[key.slice(8)]=record.value;
    else if(key.startsWith('hidden:'))hidden[key.slice(7)]=record.value;
  }
  // Keep this device's library order and append titles saved elsewhere.
  const library=[...[...metadata.keys()].filter(id=>saved.has(id)),...[...saved.keys()].filter(id=>!metadata.has(id))].map(id=>saved.get(id)!);
  store('hasimio:library',library);store('hasimio:addons',addons);store(settingsKey,settings,text=>sameEntries(text,settings));store(hiddenKey,hidden,text=>sameEntries(text,hidden));
  // The playing position counts as stored: an upload that only carried it leaves the history file alone.
  if(!sameValues(playbackHistory(),progress)){profileStorage.setItem('hasimio:playback-progress:v1',JSON.stringify(progress));dropLivePosition();}
  window.dispatchEvent(new Event('hasimio:remote-data'));window.dispatchEvent(new Event('hasimio:playback-progress'));
}
