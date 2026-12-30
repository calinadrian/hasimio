import {afterEach,describe,expect,it,vi} from 'vitest';
import {mergeDuplicateStreams,searchStreams,SOURCE_TIMEOUT_MS,type StreamSearchState} from './stream-search';
import {yts,torrentio} from './catalogs';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
const response=(name:string)=>new Response(JSON.stringify({streams:[{name,url:`https://example.com/${name}.mp4`}]}));
describe('progressive source search',()=>{
  it('publishes fast sources while a slower extension is still pending, preserving extension order',async()=>{
    let finishSlow!:(value:Response)=>void;
    vi.stubGlobal('fetch',vi.fn((url:string)=>url.includes('/yts/')?new Promise<Response>(resolve=>{finishSlow=resolve;}):Promise.resolve(response('fast'))));
    const states:StreamSearchState[]=[];
    const done=searchStreams([yts,torrentio],'movie','tt123',new AbortController().signal,state=>states.push(state));
    await vi.waitFor(()=>expect(states.at(-1)?.streams[0]?.name).toBe('fast'));
    expect(states.at(-1)?.pending).toBe(1);
    finishSlow(response('slow'));await done;
    expect(states.at(-1)?.streams.map(s=>s.name)).toEqual(['slow','fast']);
    expect(states.at(-1)?.pending).toBe(0);
  });
  it('keeps successful results when another provider fails',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('/yts/')?new Response('Unavailable',{status:503}):response('fast')));
    const states:StreamSearchState[]=[];
    await searchStreams([yts,torrentio],'movie','tt123',new AbortController().signal,state=>states.push(state));
    expect(states.at(-1)).toMatchObject({pending:0,failed:['YTS'],streams:[{name:'fast'}]});
  });
  it('keeps good rows from a mixed response without letting malformed metadata reach the player',async()=>{
    const url='https://example.com/film.mp4',infoHash='1'.repeat(40);
    const streams=[
      null,3,[],{}, {infoHash:123}, {infoHash:'invalid'}, {infoHash,fileIdx:-1},
      {url,infoHash:123,title:{},name:false,provider:[],alsoFrom:'bad',subtitleTrack:{url,language:3},sizeBytes:-4},
      {infoHash,fileIdx:0,seeders:4,alsoFrom:['Source B',{}],filename:'film.mkv'},
      {infoHash,seeders:7,alsoFrom:{}},
    ];
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({streams})));
    const states:StreamSearchState[]=[];
    await searchStreams([yts],'movie','tt123',new AbortController().signal,state=>states.push(state));
    expect(states.at(-1)).toEqual({pending:0,failed:[],streams:[
      {url},{infoHash,fileIdx:0,seeders:7,alsoFrom:['Source B'],filename:'film.mkv'},
    ]});
  });
  it('reports an entirely malformed provider while still publishing working providers',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('/yts/')?Response.json({streams:[null,{infoHash:123}]}):response('fast')));
    const states:StreamSearchState[]=[];
    await searchStreams([yts,torrentio],'movie','tt123',new AbortController().signal,state=>states.push(state));
    expect(states.at(-1)).toMatchObject({pending:0,failed:['YTS'],streams:[{name:'fast'}]});
  });
  it('preserves direct, external and YouTube sources and valid attached subtitles',async()=>{
    const streams=[
      {url:'https://example.com/film.mkv',debrid:'cached',subtitleTrack:{url:'https://example.com/film.vtt',label:'Romanian',language:'ron'}},
      {externalUrl:'https://example.com/watch'}, {ytId:'test-video_id'},
    ];
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({streams})));
    const states:StreamSearchState[]=[];
    await searchStreams([torrentio],'movie','tt123',new AbortController().signal,state=>states.push(state));
    expect(states.at(-1)).toEqual({pending:0,failed:[],streams});
  });
  it('stops publishing after navigation aborts the search',async()=>{
    let finish!:(value:Response)=>void;
    vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve;})));
    const controller=new AbortController(),update=vi.fn();
    const done=searchStreams([torrentio],'movie','tt123',controller.signal,update);
    expect(update).toHaveBeenCalledTimes(1);
    controller.abort();finish(response('stale'));await done;
    expect(update).toHaveBeenCalledTimes(1);
  });
  it('bounds provider requests and passes navigation cancellation to fetch',async()=>{
    const timeout=vi.spyOn(AbortSignal,'timeout');
    const fetch=vi.fn(async(_url:string,_options:RequestInit)=>response('fast'));vi.stubGlobal('fetch',fetch);
    const controller=new AbortController();
    await searchStreams([torrentio],'movie','tt123',controller.signal,()=>{});
    expect(timeout).toHaveBeenCalledWith(SOURCE_TIMEOUT_MS);
    const signal=fetch.mock.calls[0][1].signal as AbortSignal;
    controller.abort();expect(signal.aborted).toBe(true);timeout.mockRestore();
  });
});
describe('duplicate sources',()=>{
  const hash='87a2d22eb879593b48b3d3ee6828f56e2bfb4415';
  it('shows a release found by two sources once, with the most seeders and both names',()=>{
    const merged=mergeDuplicateStreams([
      {provider:'Torrentio',infoHash:hash,fileIdx:0,seeders:931,title:'Deadpool\n👤 931 💾 1.4 GB'},
      {provider:'The Pirate Bay',infoHash:hash.toUpperCase(),seeders:940,sizeBytes:1503238553},
      {provider:'TorrentDownloads',infoHash:'b'.repeat(40),seeders:347},
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({provider:'Torrentio',fileIdx:0,seeders:940,sizeBytes:1503238553,alsoFrom:['The Pirate Bay']});
  });
  it('keeps the record that names its file, and names the source of the one it replaces',()=>{
    const [only]=mergeDuplicateStreams([{infoHash:hash,seeders:5},{infoHash:hash,fileIdx:3,seeders:2}],['The Pirate Bay','Torrentio']);
    expect(only).toMatchObject({fileIdx:3,seeders:5,alsoFrom:['The Pirate Bay']});
  });
  it('keeps different files of one torrent and direct links apart',()=>{
    const pack=mergeDuplicateStreams([{infoHash:hash,fileIdx:1},{infoHash:hash,fileIdx:2},{url:'https://example.com/a.mp4'},{url:'https://example.com/a.mp4'}]);
    expect(pack).toHaveLength(4);
    expect(pack.some(stream=>stream.alsoFrom)).toBe(false);
  });
});
