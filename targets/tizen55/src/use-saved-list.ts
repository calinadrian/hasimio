import {useEffect,useRef,useState} from 'react';
import {profileStorage} from './profile-storage';
import {validateManifest,type Addon,type Meta} from './media';
import {sameTitle} from './anime-series';
import {notify} from './Toast';

function readList<T>(key:string,fallback:T[],check:(item:T)=>boolean){
  const raw=profileStorage.getItem(key);
  if(raw===null)return fallback;
  const data=JSON.parse(raw);
  if(!Array.isArray(data)||!data.every(check))throw Error('Unreadable list');
  return data as T[];
}

const isTitle=(meta:Meta)=>typeof meta?.id==='string'&&typeof meta.name==='string'&&typeof meta.type==='string';
const isSource=(addon:Addon)=>typeof addon?.url==='string'&&!!validateManifest(addon.manifest);
const legacyKey='hasimio:watch-later';

export function readLibrary(){
  const library=readList<Meta>('hasimio:library',[],isTitle);
  const legacy=readList<Meta>(legacyKey,[],isTitle);
  for(const item of legacy){
    if(!library.some(meta=>sameTitle(meta,item)))library.push(item);
  }
  return {value:library,legacy:legacy.length?legacy:undefined};
}

type Snapshot<T>={value:T[];legacy?:Meta[];unreadable?:boolean};
function useSavedList<T>(key:string,name:string,load:()=>Snapshot<T>,fallback:T[]){
  const read=():Snapshot<T>=>{
    try{return load();}
    catch{return {value:fallback,unreadable:true};}
  };
  const [initial]=useState(read);
  const snapshot=useRef(initial);
  const [value,setValue]=useState(initial.value);
  const [issue,setIssue]=useState('');
  const [attempt,retry]=useState(0);
  const unreadable=`Couldn't read your ${name}. The original data has been kept. Changes are temporary.`;
  useEffect(()=>{
    // Never persist fallback values over unreadable storage, even after an
    // automatic metadata refresh or extension migration changes the list.
    if(snapshot.current.unreadable){setIssue(unreadable);return;}
    try{
      const text=JSON.stringify(value);
      if(profileStorage.getItem(key)!==text){
        profileStorage.setItem(key,text);
        window.dispatchEvent(new Event('hasimio:local-data'));
      }
      // Only remove the old list after the merged library was saved. Leave
      // newer writes from another window alone.
      const legacy=snapshot.current.legacy;
      if(legacy&&profileStorage.getItem(legacyKey)===JSON.stringify(legacy)){
        profileStorage.removeItem(legacyKey);
        snapshot.current.legacy=undefined;
      }
      setIssue('');
    }catch{
      const warning=`Couldn't save your ${name}. Check storage on this device before closing Hasimio.`;
      setIssue(warning);
      notify(warning,undefined,'warning');
    }
  },[value,key,name,attempt,unreadable]);

  useEffect(()=>{
    const update=()=>{
      const next=read();
      snapshot.current=next;
      if(next.unreadable){setIssue(unreadable);return;}
      setIssue('');
      setValue(previous=>!next.legacy&&JSON.stringify(previous)===JSON.stringify(next.value)?previous:next.value);
    };
    window.addEventListener('hasimio:remote-data',update);
    return()=>window.removeEventListener('hasimio:remote-data',update);
  },[key,unreadable]);
  return [value,setValue,issue,snapshot.current.unreadable?undefined:()=>retry(n=>n+1)] as const;
}

export const useLibrary=()=>useSavedList('hasimio:library','library',readLibrary,[]);
export const useAddons=(defaults:Addon[])=>useSavedList('hasimio:addons','extensions',
  ()=>({value:readList('hasimio:addons',defaults,isSource)}),defaults);
