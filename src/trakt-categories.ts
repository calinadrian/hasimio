import {useSyncExternalStore} from 'react';
import type {Meta} from './media';
import {profileStorage,currentProfile,storageKey} from './profile-storage';
import {storedJson,readStoredJson} from './compact-json';
export type MembershipKind='movie'|'show'|'season'|'episode';
export type CategoryMember={kind:MembershipKind;titleId:string;parentTrakt?:number;season?:number;episode?:number};
type Source='fixed'|'owned'|'liked'|'collaboration';
type DirectorySource=Exclude<Source,'fixed'>;
export type TraktCategory={key:string;name:string;kind:'collection'|'list'|'watchparts'|'unmatched';source:Source;editable:boolean;status:'verified'|'stale'|'unavailable';error?:string;rows:number;titles:Meta[];members:CategoryMember[];unmatched:number;unresolved:string[];observations?:{id:string;type:'movie'|'series';watched?:boolean;inProgress?:boolean;watchLater?:boolean}[]};
type Remote=Omit<TraktCategory,'rows'|'titles'|'members'|'unmatched'|'unresolved'>&Partial<Pick<TraktCategory,'rows'|'titles'|'members'|'unmatched'|'unresolved'>>;
type Snapshot={version:1;directories:Record<DirectorySource,boolean>;categories:Remote[];errors:string[]};
export type TraktCategorySummary={verified:number;stale:number;unavailable:number;unmatched:number;directoryVerified:boolean;error?:string};
type Store={version:1;categories:TraktCategory[]};
export type CategoryInvoke=<T>(action:string,input?:unknown)=>Promise<T>;
const key='hasimio:trakt-categories:v1',event='hasimio:trakt-categories',empty:TraktCategory[]=[];
const generations=new Map<string,number>();
const profileId=()=>currentProfile()?.id??'default';
function generation(profile:string){const n=(generations.get(profile)??0)+1;generations.set(profile,n);return n;}
let memo:{text:string|null;profile:string;data:TraktCategory[]}|undefined;
function read():TraktCategory[]{const text=profileStorage.getItem(key),profile=profileId();if(memo&&memo.text===text&&memo.profile===profile)return memo.data;
  if(text===null){memo={text,profile,data:empty};return empty;}
  const data=readStoredJson<Store>(text);if(data?.version!==1||!Array.isArray(data.categories)||!data.categories.every(c=>c&&typeof c.key==='string'&&Array.isArray(c.titles)&&Array.isArray(c.members)&&Array.isArray(c.unresolved)))throw Error('Saved Trakt category data is unreadable. It has not been overwritten.');
  memo={text,profile,data:data.categories};return data.categories;
}
function subscribe(update:()=>void){window.addEventListener(event,update);const storage=(e:StorageEvent)=>{if(!e.key||e.key===storageKey(key))update();};window.addEventListener('storage',storage);return()=>{window.removeEventListener(event,update);window.removeEventListener('storage',storage);};}
function safeRead(){try{return read();}catch{return empty;}}
export function useTraktCategories(){return useSyncExternalStore(subscribe,safeRead,()=>empty);}
// The only persisted data is a refetchable mirror. Personal Hasimio and watched data live in other stores.
export function resetTraktCategories(){generation(profileId());profileStorage.removeItem(key);memo=undefined;window.dispatchEvent(new Event(event));}
export function mergeTraktCategories(previous:TraktCategory[],snapshot:Snapshot):TraktCategory[]{
  if(snapshot?.version!==1||!snapshot.directories||!Array.isArray(snapshot.categories)||!Array.isArray(snapshot.errors))throw Error('Could not verify Trakt category snapshot.');
  const next=new Map<string,TraktCategory>(),old=new Map(previous.map(c=>[c.key,c]));
  for(const c of snapshot.categories){
    if(!c||typeof c.key!=='string'||typeof c.name!=='string'||next.has(c.key))throw Error('Invalid Trakt category.');
    if(c.status==='verified'){
      if(!Array.isArray(c.titles)||!Array.isArray(c.members)||!Array.isArray(c.unresolved)||!Number.isSafeInteger(c.rows)||!Number.isSafeInteger(c.unmatched)||c.rows!==c.members.length+c.unresolved.length)throw Error('Trakt category totals could not be verified.');
      next.set(c.key,c as TraktCategory);
    }else if(c.status==='unavailable'){
      const existing=old.get(c.key);if(existing&&(existing.status==='verified'||existing.status==='stale'))next.set(c.key,{...existing,name:c.name,editable:false,status:'stale',error:c.error});
      else next.set(c.key,{...c,editable:false,status:'unavailable',rows:0,titles:[],members:[],unmatched:0,unresolved:[]});
    }else throw Error('Invalid Trakt category status.');
  }
  for(const c of previous)if(!next.has(c.key)&&(c.source==='fixed'||snapshot.directories[c.source]!==true))next.set(c.key,{...c,editable:false,status:c.status==='unavailable'?'unavailable':'stale',error:'The directory could not be verified.'});
  return [...next.values()];
}
export async function refreshTraktCategories(profile:string,invoke:CategoryInvoke,coreUnmatched?:TraktCategory):Promise<TraktCategorySummary>{
  if(profileId()!==profile)throw Error('Profile changed.');const n=generation(profile);
  let snapshot:Snapshot;try{snapshot=await invoke<Snapshot>('pullCategories');}catch{snapshot={version:1,directories:{owned:false,liked:false,collaboration:false},categories:[],errors:['Category sync failed; previous data kept.']};}
  if(profileId()!==profile||generations.get(profile)!==n)throw Error('Category refresh superseded.');
  if(coreUnmatched?.key==='coreUnmatched'&&coreUnmatched.kind==='unmatched'&&coreUnmatched.source==='fixed'&&coreUnmatched.status==='verified'&&!coreUnmatched.editable)snapshot={...snapshot,categories:[...snapshot.categories,coreUnmatched]};
  const categories=mergeTraktCategories(read(),snapshot);const value=storedJson({version:1,categories});profileStorage.setItem(key,value);
  if(profileStorage.getItem(key)!==value)throw Error('Could not verify saved Trakt categories.');
  memo={text:value,profile,data:categories};window.dispatchEvent(new Event(event));
  return {verified:categories.filter(c=>c.status==='verified').length,stale:categories.filter(c=>c.status==='stale').length,unavailable:categories.filter(c=>c.status==='unavailable').length,unmatched:categories.reduce((n,c)=>n+c.unmatched,0),directoryVerified:Object.values(snapshot.directories).every(Boolean),...(snapshot.errors.length?{error:snapshot.errors.join(' ')}:{})};
}
