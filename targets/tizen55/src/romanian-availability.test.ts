import {describe,it,expect,vi} from 'vitest';
import {prepareRomanianRow,scanRomanianRow,inspectRomanianTitle,representativeEpisodes,createRomanianScope,ROMANIAN_BATCH} from './romanian-availability';
import {titles,type CatalogRow} from './catalogs';
import type {Addon,Meta} from './media';

const provider=(id:string,enabled=true):Addon=>({url:'https://fixture.invalid/'+id+'/manifest.json',enabled,manifest:{id,name:id,description:'Synthetic fixture',version:'1',types:['series'],idPrefixes:['tt'],resources:['stream'],catalogs:[]}});
const a=provider('a'),b=provider('b');
const list=(n:number,start=0):Meta[]=>Array.from({length:n},(_,i)=>({id:'tt'+(1000+i+start),name:'Fixture '+i,type:'series',videos:[{id:'tt'+(1000+i+start)+':1:3',season:1,episode:3},{id:'tt'+(1000+i+start)+':2:5',season:2,episode:5}]}));
const row=(items:Meta[],hasMore=false,skip=items.length):CatalogRow=>({key:'org.hasimio.titles:series:romanian',title:'Romanian series',source:'Hasimio Titles',items,addon:titles,catalog:titles.manifest.catalogs.find(c=>c.id==='romanian')!,skip,hasMore});
const controller=()=>new AbortController();
const soundlessSource={url:'https://fixture.invalid/public-domain-test.mp4'};
const emptySearch=vi.fn(async(_sources,_type,_id,_signal,update)=>update({streams:[],pending:0,failed:[]}));
const fake=(overrides:Partial<NonNullable<Parameters<typeof inspectRomanianTitle>[3]>>={})=>({metadata:vi.fn(async meta=>meta),search:emptySearch,catalog:vi.fn(async()=>row([])),now:()=>1_800_000_000_000,...overrides});
describe('Romanian title availability',()=>{
  it('only uses real episode IDs, skipping future episodes, specials, mismatched IDs and missing numbers',()=>{
    const meta={...list(1)[0],videos:[{id:'tt1000:0:1'},{id:'tt1000:3:0'},{id:'wrong:1:1'},{id:'tt1000:1:4'},{id:'tt1000:1:9',aired:false},{id:'tt1000:2:7',released:'2090-01-01'},{id:'tt1000:2:6'}]};
    expect(representativeEpisodes(meta)).toEqual(['tt1000:1:4','tt1000:2:6']);
    expect(representativeEpisodes({...meta,videos:[]})).toEqual([]);
  });
  it('skips disabled addons and marks positive results using exact episode ID',async()=>{
    const search=vi.fn(async(sources,_t,id,_signal,update)=>{expect(sources).toEqual([a]);expect(id).toBe('tt1000:1:3');update({streams:[soundlessSource],pending:0,failed:[]});});
    expect(await inspectRomanianTitle(list(1)[0],[a,provider('off',false)],controller().signal,fake({search}))).toBe('available');
    expect(search).toHaveBeenCalledTimes(1);
  });
  it('does not advertise uncached debrid-only links; keeps checking later providers',async()=>{
    const uncached={...soundlessSource,debrid:'uncached' as const};
    const firstBatch=vi.fn(async(_sources,_t,_id,_sig,update)=>update({streams:[uncached],pending:0,failed:[]}));
    expect(await inspectRomanianTitle(list(1)[0],[a],controller().signal,fake({search:firstBatch}))).toBe('empty');
    const visited:string[][]=[];
    const search=vi.fn(async(sources:Addon[],_t,_id,signal:AbortSignal,update)=>{
      const ids=sources.map(s=>s.manifest.id);visited.push(ids);
      update({streams:ids.includes('c')?[{...soundlessSource,debrid:'cached' as const}]:[uncached],pending:0,failed:[]});
      expect(signal.aborted).toBe(ids.includes('c'));
    });
    expect(await inspectRomanianTitle(list(1)[0],[a,b,provider('c')],controller().signal,fake({search}))).toBe('available');
    expect(visited).toEqual([['a','b'],['c']]);
  });
  it('tries another actual episode when first is empty; not a fabricated premiere',async()=>{
    const seen:string[]=[];
    const search=vi.fn(async(_s,_t,id,_sig,update)=>{seen.push(id);update({streams:id.endsWith('2:5')?[soundlessSource]:[],pending:0,failed:[]});});
    expect(await inspectRomanianTitle(list(1)[0],[a],controller().signal,fake({search}))).toBe('available');
    expect(seen).toEqual(['tt1000:1:3','tt1000:2:5']);
  });
  it('distinguishes confirmed empty from missing episodes or provider failures',async()=>{
    const meta=list(1)[0],signal=controller().signal;
    expect(await inspectRomanianTitle(meta,[a],signal,fake())).toBe('empty');
    expect(await inspectRomanianTitle({...meta,videos:[]},[a],signal,fake())).toBe('unknown');
    expect(await inspectRomanianTitle({...meta,metadataPartial:true},[a],signal,fake())).toBe('unknown');
    const fail=vi.fn(async(_s,_t,_id,_sig,update)=>update({streams:[],pending:0,failed:['provider unavailable']}));
    expect(await inspectRomanianTitle(meta,[a,b],signal,fake({search:fail}))).toBe('unknown');
    const external=vi.fn(async(_s,_t,_id,_sig,update)=>update({streams:[{externalUrl:'https://fixture.invalid/info'}],pending:0,failed:[]}));
    expect(await inspectRomanianTitle(meta,[a],signal,fake({search:external}))).toBe('empty');
  });
  it('one working source wins despite another provider failing',async()=>{
    const search=vi.fn(async(_s,_t,_id,_sig,update)=>update({streams:[soundlessSource],pending:0,failed:['slow']}));
    expect(await inspectRomanianTitle(list(1)[0],[a,b],controller().signal,fake({search}))).toBe('available');
  });
  it('never exposes unchecked or broken titles; continues after a completely empty batch',async()=>{
    const scope=createRomanianScope(),signal=controller().signal;
    const search=vi.fn(async(_s,_t,id,_sig,update)=>update({streams:id.startsWith('tt1012:')?[soundlessSource]:[],pending:0,failed:[]}));
    const catalog=vi.fn(async(_addon:Addon,_cat:CatalogRow['catalog'],_query:string,_skip?:number)=>row(list(2,13),false,15));
    const deps=fake({search,catalog});
    let next=prepareRomanianRow(row(list(13),true),scope);
    expect(next.items).toEqual([]);
    next=await scanRomanianRow(next,scope,[a],signal,deps);
    expect(next.items).toEqual([]);expect(next.hasMore).toBe(true);expect(next.romanian?.checked).toBe(ROMANIAN_BATCH);expect(catalog).not.toHaveBeenCalled();
    next=await scanRomanianRow(next,scope,[a],signal,deps);
    expect(next.items.map(m=>m.id)).toEqual(['tt1012']);expect(next.hasMore).toBe(true);
    next=await scanRomanianRow(next,scope,[a],signal,deps);
    expect(next.items.map(m=>m.id)).toEqual(['tt1012']);expect(next.hasMore).toBe(false);expect(catalog).toHaveBeenCalledTimes(1);expect(catalog.mock.calls[0][3]).toBe(13);
  });
  it('bounds concurrent checks and uses expiring cache only within the configured scope',async()=>{
    const scope=createRomanianScope(),signal=controller().signal,prepared=prepareRomanianRow(row(list(20)),scope);
    let at=100000,active=0,peak=0,calls=0;
    const search=vi.fn(async(sources,_t,_id,_sig,update)=>{expect(sources.length).toBeLessThanOrEqual(2);active++;peak=Math.max(peak,active);calls++;await new Promise(r=>setTimeout(r,1));active--;update({streams:[soundlessSource],pending:0,failed:[]});});
    const deps=fake({search,now:()=>at});
    const scan=await scanRomanianRow(prepared,scope,[a,b,provider('c')],signal,deps);
    expect(scan.items.length).toBe(ROMANIAN_BATCH);expect(peak).toBeLessThanOrEqual(3);
    await scanRomanianRow(prepared,scope,[a,b,provider('c')],signal,deps);expect(calls).toBe(ROMANIAN_BATCH);
    at+=31*60_000;await scanRomanianRow(prepared,scope,[a,b,provider('c')],signal,deps);expect(calls).toBe(ROMANIAN_BATCH*2);
    const other=createRomanianScope();await expect(scanRomanianRow(prepared,other,[a],signal,deps)).rejects.toThrow('Aborted');
    await scanRomanianRow(prepareRomanianRow(row(list(3)),other),other,[a],signal,deps);expect(calls).toBe(ROMANIAN_BATCH*2+3);
  });
  it('cancels stale work without storing results or showing late positives',async()=>{
    const scope=createRomanianScope(),abort=controller();
    const search=vi.fn(async(_s,_t,_id,_sig,update)=>{abort.abort();update({streams:[soundlessSource],pending:0,failed:[]});});
    await expect(scanRomanianRow(prepareRomanianRow(row(list(5)),scope),scope,[a],abort.signal,fake({search}))).rejects.toThrow('Aborted');
    expect(scope.cache.size).toBe(0);
  });
  it('retries unknowns after a short cooldown rather than permanently blacklisting',async()=>{
    let time=100000,working=false;
    const search=vi.fn(async(_s,_t,_id,_sig,update)=>update({streams:working?[soundlessSource]:[],pending:0,failed:working?[]:['offline']}));
    const scope=createRomanianScope(),signal=controller().signal,prepared=prepareRomanianRow(row(list(1)),scope),deps=fake({search,now:()=>time});
    const empty=await scanRomanianRow(prepared,scope,[a],signal,deps);expect(empty.items).toEqual([]);expect(empty.romanian?.unknown).toBe(1);
    working=true;time+=120_000;
    const rechecked=await scanRomanianRow(prepared,scope,[a],signal,deps);expect(rechecked.items.length).toBe(1);
  });
});
