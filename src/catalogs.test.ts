import {afterEach, describe, expect, it, vi} from 'vitest';
import {addDefaultCatalogs, migrateAnimeSource, defaultAddons, kitsu, cinemeta, catalogSelection, loadCatalog, loadMetadata, completeMetadata, loadMetadataQueue, needsMetadata, topResults} from './catalogs';
import {calendarEvents, nextRelease, releaseCountdown, defaultEpisode, episodeLabel, supports, type Meta} from './media';
import {pirateBay,updatePlaybackAddon,titles,replaceCinemeta,yts,addYtsSource,eztv,addEztvSource,torrentDownloads,addTorrentDownloadsSource,torrentClaw,addTorrentClawSource,torrentio,comet,addStremioSource,sourceMigrations,ext} from './catalogs';
import {torrentClawManifest} from '../shared/torrentclaw-manifest.mjs';
const enabledClaw = {...torrentClaw,enabled:true};
afterEach(() => vi.unstubAllGlobals());
describe('default catalogs and anime discovery', () => {
  it('removes the retired FileList extension from saved and synced profiles',()=>{
    const retired=[{url:'/api/extensions/filelist/manifest.json',enabled:true,manifest:{id:'org.hasimio.filelist',name:'FileList',version:'1.0.0',resources:['stream'],types:['movie']}}];
    expect(migrateAnimeSource([...retired,kitsu] as typeof defaultAddons)).toEqual([kitsu]);
    expect(defaultAddons.some(addon=>/filelist/i.test(addon.url+addon.manifest.id))).toBe(false);
  });
  it('runs each one-time source addition under its own flag, preserving later removals',()=>{
    const flags=sourceMigrations.map(([flag])=>flag);
    expect(new Set(flags).size).toBe(flags.length);
    expect(flags).toEqual(['hasimio:remove-filelist-v1','hasimio:piratebay-v1','hasimio:yts-v1','hasimio:eztv-v1','hasimio:torrentdownloads-v1','hasimio:torrentclaw-v1','hasimio:titles-v1','hasimio:torrentio-v1','hasimio:comet-v1','hasimio:ext-v1']);
    const migrated=sourceMigrations.reduce((existing,[,apply])=>apply(existing),[] as typeof defaultAddons);
    expect(migrated.map(a=>a.manifest.id)).toEqual([pirateBay,yts,eztv,torrentDownloads,torrentClaw,titles,torrentio,comet,ext].map(a=>a.manifest.id));
    expect(migrated.find(a=>a.manifest.id===torrentClaw.manifest.id)?.enabled).toBe(false);
    expect(migrated.find(a=>a.manifest.id===ext.manifest.id)?.enabled).toBe(false);
  });
  it('adds Torrentio and Comet once, preserving configured and disabled sources',()=>{
    expect(defaultAddons).toContain(torrentio);expect(defaultAddons).toContain(comet);
    expect(torrentio.enabled).toBe(true);expect(comet.enabled).toBe(false);
    for(const source of [torrentio,comet]){
      expect(addStremioSource([],source)).toEqual([source]);
      expect(addStremioSource([{...source,enabled:false}],source)).toEqual([{...source,enabled:false}]);
      expect(supports({...source,enabled:true},'stream','anime','kitsu:1:2')).toBe(true);
    }
    const custom={...comet,url:'https://comet.elfhosted.com/settings/manifest.json',manifest:{...comet.manifest,id:'comet.elfhosted.com'}};
    expect(addStremioSource([custom],comet)).toEqual([custom]);
  });
  it('ships TorrentClaw disabled and shares the engine manifest',()=>{
    expect(torrentClaw.enabled).toBe(false);
    expect(catalogSelection(defaultAddons,'','All').filter(c=>c.addon===torrentClaw)).toHaveLength(0);
    expect(torrentClaw.manifest).toBe(torrentClawManifest);
  });
  it('keeps TorrentClaw discovery visible once enabled and upgrades saved playback-only manifests',()=>{
    const addons=defaultAddons.map(a=>a===torrentClaw?enabledClaw:a);
    expect(catalogSelection(addons,'','All').filter(c=>c.addon===enabledClaw)).toHaveLength(2);
    expect(catalogSelection(addons,'Temptation Island RO','Series').filter(c=>c.addon===enabledClaw)).toHaveLength(1);
    const old={...torrentClaw,enabled:false,manifest:{...torrentClaw.manifest,version:'1.0.0',resources:['stream'],catalogs:[]}};
    expect(updatePlaybackAddon([old])).toEqual([{...torrentClaw,enabled:false}]);
    expect(updatePlaybackAddon([yts])).toEqual([yts]);
    expect(supports(enabledClaw,'meta','series','tmdb:62767')).toBe(true);
    expect(supports(enabledClaw,'stream','series','tmdb:62767:1:2')).toBe(true);
  });
  it('advances provider pagination even when some remote entries cannot be mapped',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({metas:[{id:'tmdb:62767',name:'Show',type:'series'}],nextSkip:50,hasMore:true}))));
    const row=await loadCatalog(torrentClaw,torrentClaw.manifest.catalogs[1],'Show');
    expect(row).toMatchObject({skip:50,hasMore:true,source:'TorrentClaw'});
    expect(row.items[0].sourceUrl).toBe(torrentClaw.url);
  });
  it('loads TorrentClaw metadata first for titles discovered there',async()=>{
    const fetch=vi.fn(async(_url:string)=>new Response(JSON.stringify({meta:{id:'tt123',name:'Show',type:'series',videos:[{id:'tt123:1:2',season:1,episode:2}]}})));
    vi.stubGlobal('fetch',fetch);
    const meta=await loadMetadata({id:'tt123',name:'Show',type:'series',sourceUrl:torrentClaw.url},defaultAddons.map(a=>a===torrentClaw?enabledClaw:a));
    expect(meta.videos?.[0].id).toBe('tt123:1:2');expect(fetch.mock.calls[0][0]).toContain('/torrentclaw/meta/series/tt123.json');
  });
  it('adds TorrentClaw once and preserves disabled settings',()=>{
    expect(defaultAddons).toContain(torrentClaw);
    expect(addTorrentClawSource([yts])).toEqual([yts,torrentClaw]);
    expect(addTorrentClawSource([{...torrentClaw,enabled:false}])).toEqual([{...torrentClaw,enabled:false}]);
    expect(supports(enabledClaw,'stream','series','tt123:1:2')).toBe(true);
    expect(supports(enabledClaw,'stream','movie','tt123')).toBe(true);
    expect(supports(enabledClaw,'stream','anime','kitsu:1:2')).toBe(false);
  });
  it('adds TorrentDownloads for movies and series, preserving disabled settings',()=>{
    expect(defaultAddons).toContain(torrentDownloads);expect(addTorrentDownloadsSource([yts])).toEqual([yts,torrentDownloads]);
    expect(addTorrentDownloadsSource([{...torrentDownloads,enabled:false}])).toEqual([{...torrentDownloads,enabled:false}]);
    expect(supports(torrentDownloads,'stream','series','tt123:1:2')).toBe(true);expect(supports(torrentDownloads,'stream','movie','tt123')).toBe(true);
    expect(supports(torrentDownloads,'stream','anime','kitsu:1:2')).toBe(false);
  });
  it('installs EZTV once for IMDb series while preserving disabled settings',()=>{
    expect(defaultAddons).toContain(eztv);expect(addEztvSource([yts])).toEqual([yts,eztv]);
    expect(addEztvSource([{...eztv,enabled:false}])).toEqual([{...eztv,enabled:false}]);
    expect(supports(eztv,'stream','series','tt123:1:2')).toBe(true);
    expect(supports(eztv,'stream','movie','tt123')).toBe(false);
    expect(supports(eztv,'stream','series','kitsu:1:2')).toBe(false);
  });
  it('adds YTS alongside Pirate Bay for movies, preserving existing disabled settings',()=>{
    expect(defaultAddons).toContain(yts);expect(defaultAddons).toContain(pirateBay);
    expect(addYtsSource([pirateBay])).toEqual([pirateBay,yts]);
    expect(addYtsSource([{...yts,enabled:false}])).toEqual([{...yts,enabled:false}]);
    expect(supports(yts,'stream','movie','tt123')).toBe(true);
    expect(supports(yts,'stream','series','tt123:1:2')).toBe(false);
    expect(supports(yts,'stream','movie','kitsu:1')).toBe(false);
  });
  it('replaces old community sources before use, preserving disabled and removed sources',()=>{
    const old={...kitsu,url:'https://anime-kitsu.strem.fun/manifest.json',enabled:false,manifest:{...kitsu.manifest,id:'community.anime.kitsu'}};
    expect(migrateAnimeSource([old])).toEqual([{...kitsu,enabled:false}]);
    expect(migrateAnimeSource([])).toEqual([]);
    expect(migrateAnimeSource([old,kitsu])).toHaveLength(1);
  });
  it('updates installed playback support while preserving disabled and removed extensions', () => {
    const [updated]=updatePlaybackAddon([{...pirateBay,enabled:false,manifest:{...pirateBay.manifest,version:'1.0.0',idPrefixes:['tt']}}]);
    expect(updated.enabled).toBe(false);
    expect(supports({...updated,enabled:true},'stream','series','kitsu:11:1')).toBe(true);
    expect(updatePlaybackAddon([])).toEqual([]);
  });
  it('gives saved profiles the new series rows while keeping Hasimio Titles disabled if it was', () => {
    const [updated]=updatePlaybackAddon([{...titles,enabled:false,manifest:{...titles.manifest,version:'1.0.0',catalogs:titles.manifest.catalogs.filter(c=>c.id!=='new'&&c.id!=='romanian')}}]);
    expect(updated.enabled).toBe(false);
    expect(updated.manifest.catalogs.filter(c=>c.type==='series').map(c=>c.id)).toEqual(['popular','new','romanian','top-rated','crime','comedy','scifi','mystery','drama','documentary','gems','action','animation','reality','similar']);
  });
  it('defaults playback to a released regular episode rather than the next calendar release', () => {
    const meta:Meta={id:'tt1',name:'Show',type:'series',videos:[{id:'special',season:0,episode:1,released:'2020-01-01'},{id:'future',season:1,episode:2,released:'2099-01-01'},{id:'pilot',season:1,episode:1,released:'2020-01-01'}]};
    expect(defaultEpisode(meta)?.id).toBe('pilot');
    expect(defaultEpisode({...meta,videos:[meta.videos![1]]})).toBeUndefined();
  });
  it('upgrades existing installations without duplicates or re-enabling disabled sources', () => {
    const existing=[{...titles,enabled:false}]; const result=addDefaultCatalogs(existing);
    expect(result).toHaveLength(2); expect(result[0].enabled).toBe(false); expect(addDefaultCatalogs(result)).toHaveLength(2);
  });
  it('replaces Cinemeta with Hasimio Titles once, keeping its enabled state', () => {
    expect(replaceCinemeta([kitsu,{...cinemeta,enabled:false}])).toEqual([kitsu,{...titles,enabled:false}]);
    expect(replaceCinemeta([cinemeta,titles])).toEqual([titles]);
    expect(replaceCinemeta([kitsu])).toEqual([kitsu,titles]);
    expect(defaultAddons.some(a => a.url === cinemeta.url)).toBe(false);
  });
  it('separates anime catalogs and respects search and required extras', () => {
    expect(catalogSelection(defaultAddons,'','Anime').every(c => c.catalog.type === 'anime')).toBe(true);
    expect(catalogSelection(defaultAddons,'naruto','Anime').map(c => c.catalog.id)).toEqual(['kitsu-anime-list']);
    expect(catalogSelection(defaultAddons,'','Movies').every(c => c.catalog.type === 'movie')).toBe(true);
    expect(catalogSelection([{...kitsu,enabled:false}],'','Anime')).toEqual([]);
  });
  it('skips malformed catalogs from previously installed extensions without losing healthy rows', () => {
    const broken = {...cinemeta,manifest:{...cinemeta.manifest,catalogs:[{id:'top',type:'movie',extra:{name:'search'}}]}} as unknown as typeof cinemeta;
    expect(catalogSelection([broken,titles],'test','Movies')).toEqual(catalogSelection([titles],'test','Movies'));
  });
  it('keeps usable search results and removes malformed optional data before ranking',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({metas:[
      {id:'tt1',name:'Show',aliases:[{name:'Alias'},'Alias'],genres:'Drama',videos:[null]},
      {id:'tt2',name:'Another Show',genres:['Drama']},
    ]})));
    const {items}=await loadCatalog(cinemeta,cinemeta.manifest.catalogs[1],'Show');
    expect(items.map(m=>m.name)).toEqual(['Show','Another Show']);
    expect(items[0].aliases).toEqual(['Alias']);
    expect(items[0].genres).toBeUndefined();
    expect(items[0].videos?.length??0).toBe(0);
    expect(items[1].genres).toEqual(['Drama']);
  });
  it('preserves anime identity when Kitsu uses series as the playback type', async () => {
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{id:'12',type:'anime',attributes:{canonicalTitle:'One Piece',subtype:'TV'}}],links:{next:'https://untrusted.invalid'}}))));
    const row=await loadCatalog(kitsu,kitsu.manifest.catalogs[1],'',20);
    expect(row.items[0]).toMatchObject({category:'anime',type:'series',sourceUrl:kitsu.url});
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('page%5Boffset%5D=20');
    expect(new URL(String(vi.mocked(fetch).mock.calls[0][0])).origin).toBe('https://kitsu.io');
  });
});
describe('automatic library release hydration', () => {
  it('keeps the previous episode list and artwork when a partial refresh omits a season',async()=>{
    const saved:Meta={id:'tt551',type:'series',name:'Show',poster:'poster.jpg',videos:[
      {id:'tt551:1:1',season:1,episode:1,title:'Pilot',released:'2026-10-19'},
      {id:'tt551:2:1',season:2,episode:1,title:'Premiere',released:'2027-01-03'}
    ]};
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({meta:{
      id:'tt551',name:'Show',poster:null,metadataPartial:true,
      videos:[{id:'tt551:1:1',season:1,episode:1,title:'Episode #1.1'},{id:'tt551:1:2',season:1,episode:2}]
    }})));
    const updated=await loadMetadata(saved,[titles]);
    expect(updated.poster).toBe('poster.jpg');
    expect(updated.videos).toEqual([saved.videos![0],{id:'tt551:1:2',season:1,episode:2},saved.videos![1]]);
  });
  it('does not overwrite a saved title with a response for a different title',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({meta:{id:'tt999',type:'series',name:'Wrong show'}})));
    const saved:Meta={id:'tt551',type:'series',name:'Show'};
    const updated=await loadMetadata(saved,[titles]);
    expect(updated).toMatchObject(saved);
    expect(updated.metadataError).toContain('could not be updated');
  });
  it('uses the failure cooldown even when a title was previously partial',()=>{
    const saved:Meta={id:'tt551',type:'series',name:'Show',metadataPartial:true,metadataError:'Offline',metadataFetchedAt:1};
    expect(needsMetadata(saved,60001)).toBe(false);
    expect(needsMetadata(saved,600001)).toBe(true);
  });
  it('retains known air dates while local episode metadata is being enriched and retries partial data sooner',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({meta:{id:'tt557',type:'series',name:'Show',metadataPartial:true,videos:[{id:'tt557:1:1',season:1,episode:1}]}}))));
    const meta=await loadMetadata({id:'tt557',type:'series',name:'Show',videos:[{id:'tt557:1:1',season:1,episode:1,released:'2026-11-02'}]},[titles]);
    expect(meta.videos?.[0].released).toBe('2026-11-02');
    expect(needsMetadata(meta,meta.metadataFetchedAt!+59000)).toBe(false);
    expect(needsMetadata(meta,meta.metadataFetchedAt!+60000)).toBe(true);
  });
  it('keeps known episode names when a partial list has placeholders',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({meta:{id:'tt558',type:'series',name:'Show',metadataPartial:true,videos:[{id:'tt558:1:1',season:1,episode:1,title:'Episode #1.1'},{id:'tt558:1:2',season:1,episode:2,title:'Episode #1.2'}]}}))));
    const meta=await loadMetadata({id:'tt558',type:'series',name:'Show',videos:[{id:'tt558:1:1',season:1,episode:1,title:'Pilot'}]},[titles]);
    expect(meta.videos?.map(video=>video.title)).toEqual(['Pilot','Episode #1.2']);
  });
  it('asks again until the dated episode list replaces a partial one',async()=>{
    vi.useFakeTimers();
    try{
      const partial:Meta={id:'tt559',type:'series',name:'Show',metadataPartial:true,videos:[{id:'tt559:1:1',season:1,episode:1}]};
      const answers=[partial,{...partial,metadataPartial:false,videos:[{id:'tt559:1:1',season:1,episode:1,released:'2026-11-02T02:00:00.000Z'}]}];
      const load=vi.fn(async()=>answers.shift()!);
      const pending=completeMetadata(partial,[titles],undefined,{load});
      await vi.advanceTimersByTimeAsync(1500);
      expect(load).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1500);
      const complete=await pending;
      expect(load).toHaveBeenCalledTimes(2);
      expect(complete.metadataPartial).toBe(false);
      expect(complete.videos?.[0].released).toBe('2026-11-02T02:00:00.000Z');
      // TVmaze stays unavailable: give up after a few tries and keep the partial list.
      const stuck=vi.fn(async()=>partial);
      const giveUp=completeMetadata(partial,[titles],undefined,{load:stuck,attempts:3});
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await giveUp).metadataPartial).toBe(true);
      expect(stuck).toHaveBeenCalledTimes(3);
      // A complete answer is returned as it is, and closing the page stops the waiting.
      expect(await completeMetadata({...partial,metadataPartial:false},[titles],undefined,{load:stuck})).toMatchObject({metadataPartial:false});
      const controller=new AbortController();
      const closed=expect(completeMetadata(partial,[titles],controller.signal,{load:stuck})).rejects.toMatchObject({name:'AbortError'});
      controller.abort();await closed;
      expect(stuck).toHaveBeenCalledTimes(3);
    }finally{vi.useRealTimers();}
  });
  it('saves each first answer at once and asks again for partial ones after the rest',async()=>{
    vi.useFakeTimers();
    try{
      const show=(id:string,extra:Partial<Meta>={}):Meta=>({id,type:'series',name:id,...extra});
      const calls:string[]=[];
      // tt1 stays partial once, tt2 always answers fully.
      const load=vi.fn(async(meta:Meta)=>{calls.push(meta.id);const n=calls.filter(id=>id===meta.id).length;return show(meta.id,{metadataPartial:meta.id==='tt1'&&n===1,metadataFetchedAt:n});});
      const loaded:[string,boolean][]=[];
      const done=loadMetadataQueue([show('tt1'),show('tt2')],[titles],new AbortController().signal,(updated,original)=>{expect(original.id).toBe(updated.id);loaded.push([updated.id,!!updated.metadataPartial]);},{workers:1,load});
      await vi.advanceTimersByTimeAsync(0);
      // tt2 is not held up while tt1 waits for its dates.
      expect(loaded).toEqual([['tt1',true],['tt2',false]]);
      await vi.advanceTimersByTimeAsync(1500);await done;
      expect(loaded).toEqual([['tt1',true],['tt2',false],['tt1',false]]);
      expect(calls).toEqual(['tt1','tt2','tt1']);
      // A title that stays partial is asked for at most `retries` more times.
      const stuck=vi.fn(async(meta:Meta)=>show(meta.id,{metadataPartial:true}));
      const finished=loadMetadataQueue([show('tt3')],[titles],new AbortController().signal,()=>{},{load:stuck,retries:2});
      await vi.advanceTimersByTimeAsync(10_000);await finished;
      expect(stuck).toHaveBeenCalledTimes(3);
    }finally{vi.useRealTimers();}
  });
  it('uses a fast fallback after 300ms instead of waiting for a stalled metadata provider',async()=>{
    vi.useFakeTimers();
    let slowSignal:AbortSignal|undefined;
    const fetch=vi.fn((url:string,options?:RequestInit)=>{
      if(url.includes('/torrentclaw/')){
        slowSignal=options?.signal as AbortSignal;
        return new Promise<Response>((_resolve,reject)=>slowSignal!.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));
      }
      return Promise.resolve(new Response(JSON.stringify({meta:{id:'tt555',type:'series',name:'Fast show',videos:[{id:'tt555:1:1',season:1,episode:1}]}})));
    });
    vi.stubGlobal('fetch',fetch);
    try{
      const pending=loadMetadata({id:'tt555',type:'series',name:'Show',sourceUrl:torrentClaw.url},[enabledClaw,titles]);
      expect(fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(300);
      expect((await pending).name).toBe('Fast show');
      expect(slowSignal?.aborted).toBe(true);
      expect(fetch).toHaveBeenCalledTimes(2);
    }finally{vi.useRealTimers();}
  });
  it('cancels metadata and delayed fallback requests when details close',async()=>{
    vi.useFakeTimers();
    const controller=new AbortController();
    const fetch=vi.fn((_url:string,options?:RequestInit)=>new Promise<Response>((_resolve,reject)=>options?.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})));
    vi.stubGlobal('fetch',fetch);
    try{
      const pending=loadMetadata({id:'tt556',type:'series',name:'Show',sourceUrl:torrentClaw.url},[enabledClaw,titles],controller.signal);
      const rejected=expect(pending).rejects.toMatchObject({name:'AbortError'});
      controller.abort();await rejected;await vi.advanceTimersByTimeAsync(1000);
      expect(fetch).toHaveBeenCalledTimes(1);
    }finally{vi.useRealTimers();}
  });
  const preview:Meta={id:'kitsu:12',type:'series',name:'One Piece',category:'anime',sourceUrl:kitsu.url};
  it('loads full episodes after saving a catalog preview, retaining anime identity', async () => {
    vi.stubGlobal('fetch',vi.fn(async url=>new Response(JSON.stringify(String(url).includes('/episodes') ? {data:[{type:'episodes',attributes:{number:1,seasonNumber:1,airdate:'2026-11-02'}}]} : {data:{id:'12',type:'anime',attributes:{canonicalTitle:'One Piece',subtype:'TV'}}}))));
    const saved=await loadMetadata(preview,defaultAddons);
    expect(saved.category).toBe('anime'); expect(needsMetadata(saved)).toBe(false);
    expect(calendarEvents([saved],new Date(2026,10,1))).toHaveLength(1);
    expect(nextRelease(saved,Date.parse('2026-10-27'))?.episode).toBe(1);
  });
  it('keeps known release dates on provider failure and reports retryable state', async () => {
    vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')));
    const saved=await loadMetadata({...preview,videos:[{id:'ep',episode:1,released:'2026-11-02T12:00:00Z'}]},defaultAddons);
    expect(saved.metadataError).toContain('could not be updated'); expect(saved.videos).toHaveLength(1);
    expect(needsMetadata(saved,saved.metadataFetchedAt!+11*60*1000)).toBe(true);
  });
  it('expires successful metadata after six hours', () => {
    const merged={...preview,seasonIds:['kitsu:12']};
    expect(needsMetadata({...merged,metadataFetchedAt:1000},1000+5*60*60*1000)).toBe(false);
    expect(needsMetadata({...merged,metadataFetchedAt:1000},1000+6*60*60*1000)).toBe(true);
  });
  it('refreshes anime saved before its seasons were merged, without hammering a failing provider', () => {
    expect(needsMetadata({...preview,metadataFetchedAt:1000},1000)).toBe(true);
    expect(needsMetadata({...preview,metadataFetchedAt:1000,metadataError:'offline'},1000)).toBe(false);
  });
});
describe('movie and episode release semantics', () => {
  it('includes exact movie release dates but never fabricates dates from a year', () => {
    const movie:Meta={id:'movie',type:'movie',name:'A movie',released:'2026-11-03T12:00:00Z'};
    expect(calendarEvents([movie],new Date(2026,10,1))[0].video.title).toBe('Movie release');
    expect(episodeLabel(movie,nextRelease(movie,0)!)).toBe('Movie release');
    expect(calendarEvents([{...movie,released:'2026',releaseInfo:'2026'}],new Date(2026,0,1))).toEqual([]);
  });
  it('keeps dated specials and anime with missing seasons, deduplicating episodes', () => {
    const episode={id:'ep',episode:0,season:0,released:'2026-11-03T12:00:00Z'};
    expect(calendarEvents([{id:'anime',name:'Anime',type:'anime',videos:[episode,episode,{id:'unknown',released:'invalid'}]}],new Date(2026,10,1))).toHaveLength(1);
    expect(nextRelease({id:'past',name:'Past',type:'series',videos:[episode]},Date.parse('2027-01-01'))).toBeUndefined();
  });
});

describe('release countdown',()=>{
  const now=Date.parse('2026-10-29T12:00:00Z');
  it('counts timed releases down to days, hours and minutes',()=>{
    expect(releaseCountdown('2026-10-30T17:00:00.000Z',now)).toBe('In 1 day, 5 hours');
    expect(releaseCountdown('2026-11-05T12:00:00.000Z',now)).toBe('In 7 days');
    expect(releaseCountdown('2026-10-29T17:30:00.000Z',now)).toBe('In 5 hours, 30 minutes');
    expect(releaseCountdown('2026-10-29T12:00:20.000Z',now)).toBe('In 1 minute');
    expect(releaseCountdown('2026-10-29T11:00:00.000Z',now)).toBeUndefined();
  });
  it('counts date-only releases in whole local days',()=>{
    const local=new Date(2026,9,29,12).getTime();
    expect(releaseCountdown('2026-10-29',local)).toBe('Today');
    expect(releaseCountdown('2026-10-30',local)).toBe('Tomorrow');
    expect(releaseCountdown('2026-11-05',local)).toBe('In 7 days');
    expect(releaseCountdown('2026-10-28',local)).toBeUndefined();
    expect(releaseCountdown('2026',local)).toBeUndefined();
  });
});

describe('search top results',()=>{
  const item=(id:string,type:string,name:string,votes?:number):Meta=>({id,type,name,votes});
  it('merges movies and series by popularity, ahead of mid-word matches, without duplicates',()=>{
    const movies={items:[item('m1','movie','The Grey',300000),item('m2','movie','Fifty Shades of Grey',330000),item('m3','movie','Greyhound',110000)]};
    const series={items:[item('s1','series',"Grey's Anatomy",350000),item('s2','series','Greyzone',4000),item('k1','series','Grey anime')]};
    expect(topResults([movies,series,{items:[movies.items[0]]}],'grey').map(m=>m.id)).toEqual(['s1','m2','m1','m3','s2','k1']);
    expect(topResults([{items:[item('a','movie','Spirited Away',900000),item('b','movie','It',500000)]}],'it').map(m=>m.id)).toEqual(['b','a']);
  });
});

 it('puts exact names and anime aliases ahead of more popular containing titles',()=>{
  const items:Meta[]=[{id:'a',type:'movie',name:'From Dusk Till Dawn',votes:380000},{id:'b',type:'series',name:'From',votes:217000},{id:'c',type:'series',name:'Other Name',category:'anime',aliases:['From'],votes:40000}];
  expect(topResults([{items}],'From').map(m=>m.id)).toEqual(['b','c','a']);
 });
 it('lets a far more popular whole-word match lead over a little-seen exact name',()=>{
  const items:Meta[]=[{id:'s',type:'series',name:'Star',votes:5668},{id:'w',type:'movie',name:'Star Wars',votes:1600000},{id:'g',type:'series',name:'Stargate SG-1',votes:150000}];
  expect(topResults([{items}],'star').map(m=>m.id)).toEqual(['w','g','s']);
  // Starting a longer word is not containing the query: Umbre keeps first place over The Umbrella Academy.
  expect(topResults([{items:[{id:'u',type:'series',name:'The Umbrella Academy',votes:320000},{id:'r',type:'series',name:'Umbre',votes:12700}]}],'umbre').map(m=>m.id)).toEqual(['r','u']);
 });
 it('keeps only matching titles in Top results, but keeps a source’s looser matches in its own row',()=>{
  const items:Meta[]=[{id:'f',type:'series',name:'Las Fierbinti',votes:3206},{id:'k',type:'series',name:'The Mysterious Cities of Gold',category:'anime',votes:1532}];
  expect(topResults([{items}],'las fierbinti',12,{matchesOnly:true}).map(m=>m.id)).toEqual(['f']);
  expect(topResults([{items}],'las fierbinti').map(m=>m.id)).toEqual(['f','k']);
 });
 it('ranks ampersand and acronym title variants in Top results',()=>{
  const items:Meta[]=[{id:'lo',type:'series',name:'Law & Order',votes:50000},{id:'sh',type:'series',name:'Agents of S.H.I.E.L.D.',votes:230000}];
  expect(topResults([{items}],'law and order',12,{matchesOnly:true}).map(m=>m.id)).toEqual(['lo']);
  expect(topResults([{items}],'agents of shield',12,{matchesOnly:true}).map(m=>m.id)).toEqual(['sh']);
  expect(topResults([{items}],'shield',12,{matchesOnly:true}).map(m=>m.id)).toEqual(['sh']);
 });
