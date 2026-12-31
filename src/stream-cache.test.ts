import {describe,expect,it,vi} from 'vitest';
import {searchStreams} from './stream-search';
import {saveDebrid} from './debrid';
import type {Addon} from './media';
import {cachedStreams,forgetStreams,storeStreams,streamCacheKey} from './stream-cache';
import type {Stream} from './media';

const stream=(name:string):Stream=>({name,infoHash:'a'.repeat(40)} as Stream);

describe('sources kept for the next episode',()=>{
  it('returns what was found for the same episode and sources, regardless of source order',()=>{
    forgetStreams();
    const key=streamCacheKey('series','tt1:1:2',[{url:'b'},{url:'a'}]);
    storeStreams(key,[stream('1080p')],1000);
    expect(cachedStreams(streamCacheKey('series','tt1:1:2',[{url:'a'},{url:'b'}]),2000)?.map(s=>s.name)).toEqual(['1080p']);
    expect(cachedStreams(streamCacheKey('series','tt1:1:3',[{url:'a'},{url:'b'}]),2000)).toBeUndefined();
  });
  it('forgets answers after twenty minutes, and never keeps an empty one',()=>{
    forgetStreams();
    const key=streamCacheKey('series','tt1:1:2',[{url:'a'}]);
    storeStreams(key,[],0);
    expect(cachedStreams(key,1)).toBeUndefined();
    storeStreams(key,[stream('720p')],0);
    expect(cachedStreams(key,20*60*1000+1)).toBeUndefined();
  });
  it('rejects a delayed prefetch after account replacement, without putting the account in a cache key',async()=>{
    const memory=new Map<string,string>();
    vi.stubGlobal('localStorage',{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v),removeItem:(k:string)=>memory.delete(k)});
    let release!:()=>void;
    vi.stubGlobal('fetch',()=>new Promise<Response>(resolve=>{release=()=>resolve(new Response(JSON.stringify({streams:[{url:'https://fixture.invalid/former-account.mp4',debrid:'cached'}]}),{status:200}));}));
    const sources=[{url:'/api/extensions/torrentio/manifest.json',manifest:{name:'Fixture'}} as Addon];
    try{
      saveDebrid({provider:'realdebrid',key:'syntheticAccountAAAA'});
      const old=streamCacheKey('series','tt1:1:2',sources);
      const request=searchStreams(sources,'series','tt1:1:2',new AbortController().signal,state=>{if(state.pending===0&&!state.failed.length)storeStreams(old,state.streams);});
      saveDebrid({provider:'realdebrid',key:'syntheticAccountBBBB'});
      const current=streamCacheKey('series','tt1:1:2',sources);
      expect(old).not.toBe(current);expect(current).not.toContain('syntheticAccount');
      storeStreams(current,[stream('current-account')]);
      release();await request;
      expect(cachedStreams(old)).toBeUndefined();
      expect(cachedStreams(current)).toEqual([stream('current-account')]);
    }finally{vi.unstubAllGlobals();forgetStreams();}
  });
  it('keeps only the most recent episodes',()=>{
    forgetStreams();
    for(let index=0;index<15;index++)storeStreams(streamCacheKey('series','e'+index,[]),[stream('s'+index)],0);
    expect(cachedStreams(streamCacheKey('series','e0',[]),1)).toBeUndefined();
    expect(cachedStreams(streamCacheKey('series','e14',[]),1)).toBeDefined();
  });
});
