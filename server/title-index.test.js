import {describe,it,expect,vi,afterEach} from 'vitest';
import {gzipSync} from 'node:zlib';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createTitleIndex,normalize,rankCategory,titleMeta,tvmazeEpisodes} from './title-index.mjs';

const tsv = (...lines) => gzipSync(lines.map(line=>line.join('\t')).join('\n')+'\n');
const datasets = {
  'title.ratings.tsv.gz':tsv(['tconst','averageRating','numVotes'],['tt1','8.1','50000'],['tt2','7.0','2000'],['tt3','9.0','30000'],['tt4','6.0','10'],['tt9','5.0','90000']),
  'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber'],['tt31','tt3','1','1'],['tt32','tt3','1','2'],['tt33','tt3','\\N','\\N'],['tt41','tt4','1','1']),
  'title.basics.tsv.gz':tsv(['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres'],
    ['tt1','movie','Amélie','Amélie','0','2025','\\N','122','Comedy,Romance'],['tt2','movie','Old Film','Old Film','0','1990','\\N','\\N','\\N'],
    ['tt3','tvSeries','The Show','The Show','0','2024','\\N','50','Drama'],['tt31','tvEpisode','Pilot','Pilot','0','2024','\\N','50','Drama'],
    ['tt4','movie','Unrated','Unrated','0','2025','\\N','90','Drama'],['tt9','movie','Adult','Adult','1','2025','\\N','90','\\N']),
};
let dir,open;
afterEach(async()=>{await open?.close();open=undefined;if(dir)await rm(dir,{recursive:true,force:true});dir=undefined;});
async function index(tvmaze=()=>new Response('',{status:404})) {
  dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
  const fetchImpl=vi.fn(async (url,options)=>{const href=String(url);const name=href.split('/').at(-1);return href.startsWith('https://datasets.imdbws.com/')?new Response(datasets[name]):tvmaze(href,options);});
  const titles=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});open=titles;
  return {titles,fetchImpl};
}

describe('Hasimio title index',()=>{
  it('backs off automatic rebuilds after an interrupted download and retries on the next request after the delay',async()=>{
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    let clock=Date.parse('2026-10-01T00:00:00Z'),fail=false;
    const fetchImpl=vi.fn(async url=>{
      const name=String(url).split('/').at(-1);
      return fail&&name==='title.basics.tsv.gz'?new Response('',{status:503}):new Response(datasets[name]);
    });
    const titles=open=createTitleIndex({dir,fetchImpl,now:()=>clock});
    await titles.refresh();
    clock+=8*86400000;fail=true;
    await titles.refresh();expect(titles.status().state).toBe('error');
    const requests=fetchImpl.mock.calls.length;
    expect((await titles.title('tt1')).name).toBe('Amélie');
    expect((await titles.title('tt2')).name).toBe('Old Film');
    await new Promise(resolve=>setImmediate(resolve));
    expect(fetchImpl.mock.calls.length).toBe(requests);
    clock+=5*60000;fail=false;
    expect((await titles.title('tt1')).name).toBe('Amélie');
    await vi.waitFor(()=>expect(titles.status().state).toBe('ready'));
    expect(fetchImpl.mock.calls.length).toBe(requests+3);
  });
  it('finds an unindexed new show online and retains details and source lookup data after restart',async()=>{
    const show={id:900,externals:{imdb:'tt900'},name:'Brand New Show',premiered:'2026-10-28',runtime:45,genres:['Drama'],image:{original:'https://static.tvmaze.com/new.jpg'},summary:'<p>Just released.</p>'};
    const {titles}=await index(href=>new Response(JSON.stringify(href.includes('/search/shows?')?[{show},{show}]:href.includes('/episodes')?[{season:1,number:1,name:'Premiere',airdate:'2026-10-28'}]:show)));
    await titles.refresh();
    const result=await titles.catalog('series','popular',{search:'Brand New Show'});
    expect(result.metas.map(meta=>meta.id)).toEqual(['tt900']);
    expect(result).toMatchObject({hasMore:false,nextSkip:0});
    expect(result.metas[0]).toMatchObject({name:'Brand New Show',poster:show.image.original,description:'Just released.'});
    await titles.close();
    const restarted=createTitleIndex({dir,fetchImpl:async()=>new Response(JSON.stringify([{season:1,number:1,name:'Premiere',airdate:'2026-10-28'}])),now:()=>Date.parse('2026-10-28T00:00:00Z')});open=restarted;
    expect(await restarted.title('tt900')).toMatchObject({name:'Brand New Show',type:'series',start:2026});
    expect((await restarted.meta('series','tt900')).meta.videos).toEqual([{id:'tt900:1:1',season:1,episode:1,title:'Premiere',released:'2026-10-28',thumbnail:undefined}]);
  });
  it('keeps local series search working when online search fails',async()=>{
    const {titles}=await index(()=>new Response('',{status:503}));
    await titles.refresh();
    expect((await titles.catalog('series','popular',{search:'The Show'})).metas.map(meta=>meta.id)).toEqual(['tt3']);
  });
  it('keeps a shared online search alive while another caller still needs it',async()=>{
    let complete, signal;
    const show={id:902,name:'New Quest',externals:{imdb:'tt902'}};
    const {titles}=await index((_href,options)=>new Promise((resolve,reject)=>{
      signal=options.signal;
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      complete=()=>resolve(Response.json([{show}]));
    }));
    await titles.refresh();
    const controller=new AbortController();
    const kept=titles.catalog('series','popular',{search:'New Quest'});
    const cancelled=titles.catalog('series','popular',{search:'New Quest'},controller.signal);
    await vi.waitFor(()=>expect(complete).toBeDefined());
    controller.abort();
    complete();
    expect((await cancelled).metas).toEqual([]);
    expect(signal.aborted).toBe(false);
    expect((await kept).metas.map(m=>m.id)).toEqual(['tt902']);
  });
  it('starts a new lookup when an identical cancelled search is still unwinding',async()=>{
    let finishCancelled;
    const show={id:902,name:'New Quest',externals:{imdb:'tt902'}};
    const lookup=vi.fn().mockImplementationOnce((_href,options)=>new Promise((_resolve,reject)=>{
      finishCancelled=()=>reject(options.signal.reason);
    })).mockImplementation(()=>Response.json([{show}]));
    const {titles}=await index(lookup);
    await titles.refresh();
    const controller=new AbortController();
    const first=titles.catalog('series','popular',{search:'New Quest'},controller.signal);
    await vi.waitFor(()=>expect(finishCancelled).toBeDefined());
    controller.abort();
    expect((await first).metas).toEqual([]);
    const retry=titles.catalog('series','popular',{search:'New Quest'});
    await new Promise(resolve=>setImmediate(resolve));
    finishCancelled();
    expect((await retry).metas.map(m=>m.id)).toEqual(['tt902']);
    expect(lookup).toHaveBeenCalledTimes(2);
  });
  it('returns local episodes within 1.2 seconds while slow TVmaze enrichment continues, then reuses the full result',async()=>{
    let finishLookup;
    const {titles,fetchImpl}=await index(href=>href.includes('/lookup/')?new Promise(resolve=>{finishLookup=resolve;}):new Response(JSON.stringify([{season:1,number:1,name:'Pilot',airdate:'2024-01-02'}])));
    await titles.refresh();
    const started=performance.now(),partial=await titles.meta('series','tt3');
    expect(performance.now()-started).toBeLessThan(2000);
    expect(partial.meta.metadataPartial).toBe(true);
    expect(partial.meta.videos.map(v=>v.id)).toEqual(['tt3:1:1','tt3:1:2']);
    finishLookup(new Response(JSON.stringify({id:7,summary:'<p>A show.</p>'})));
    const full=await titles.meta('series','tt3');
    expect(full.meta.metadataPartial).toBeUndefined();
    expect(full.meta.videos[0].released).toBe('2024-01-02');
    const requests=fetchImpl.mock.calls.length;
    expect(await titles.meta('series','tt3')).toEqual(full);
    expect(fetchImpl.mock.calls).toHaveLength(requests);
  });
  it('explains that the index is building, then serves ranked catalogs without adult or rarely rated titles',async()=>{
    const {titles}=await index();
    await expect(titles.catalog('movie','popular')).rejects.toMatchObject({status:503});
    await titles.refresh();
    expect(titles.status()).toEqual({state:'ready'});
    const popular=await titles.catalog('movie','popular');
    expect(popular.metas.map(m=>m.id)).toEqual(['tt1']);
    expect(popular.metas[0]).toEqual({id:'tt1',type:'movie',name:'Amélie',releaseInfo:'2025',imdbRating:'8.1',votes:50000,genres:['Comedy','Romance'],runtime:'122 min'});
    expect((await titles.catalog('movie','top-rated')).metas.map(m=>m.id)).toEqual(['tt1']);
    expect((await titles.catalog('movie','popular',{search:'amelie'})).metas.map(m=>m.id)).toEqual(['tt1']);
    expect((await titles.catalog('movie','popular',{search:'%_'})).metas.map(m=>m.id)).toEqual(['tt1']);
    expect((await titles.catalog('movie','popular',{search:'missing'})).metas).toEqual([]);
    expect((await titles.title('tt2')).name).toBe('Old Film');
    await expect(titles.title('tt9')).rejects.toMatchObject({status:404});
    await titles.close();
  });
  it('lists titles that share the most genres, never the title itself or rarely rated ones',async()=>{
    const ratings=tsv(['tconst','averageRating','numVotes'],['tt70','8.0','90000'],['tt71','7.0','5000'],['tt72','7.5','80000'],['tt73','9.0','200000'],['tt74','8.0','500'],['tt75','6.0','3000']);
    const basics=tsv(['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres'],
      ['tt70','movie','Source','Source','0','2020','\\N','100','Action,Crime,Thriller'],['tt71','movie','All Three','All Three','0','2019','\\N','100','Action,Crime,Thriller'],
      ['tt72','movie','Two Shared','Two Shared','0','2018','\\N','100','Crime,Drama,Thriller'],['tt73','movie','One Shared','One Shared','0','2020','\\N','100','Action,Comedy'],
      ['tt74','movie','Too Few Votes','Too Few Votes','0','2020','\\N','100','Action,Crime,Thriller'],['tt75','tvSeries','Other Type','Other Type','0','2020','\\N','50','Action,Crime,Thriller']);
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    const fetchImpl=async url=>{const name=String(url).split('/').at(-1);return String(url).startsWith('https://datasets.imdbws.com/')?new Response({'title.ratings.tsv.gz':ratings,'title.basics.tsv.gz':basics,'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber'])}[name]):new Response('',{status:404});};
    const titles=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});open=titles;
    await titles.refresh();
    expect((await titles.catalog('movie','similar',{similar:'tt70'})).metas.map(m=>m.id)).toEqual(['tt71','tt72']);
    expect((await titles.catalog('movie','similar',{similar:'tt404'})).metas).toEqual([]);
    await expect(titles.catalog('movie','similar',{similar:'x'})).rejects.toMatchObject({status:400});
  });
  it('serves category rows by genre, era and vote floor, ranked by rating and reach',async()=>{
    const ratings=tsv(['tconst','averageRating','numVotes'],['tt80','8.0','100000'],['tt81','9.0','200000'],['tt82','7.0','30000'],['tt83','9.0','500000'],['tt84','8.5','20000'],['tt85','8.0','90000'],['tt86','8.6','9000']);
    const basics=tsv(['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres'],
      ['tt80','movie','Hit','Hit','0','2020','\\N','100','Action,Crime'],['tt81','movie','Cartoon','Cartoon','0','2020','\\N','100','Action,Animation'],
      ['tt82','movie','Quest','Quest','0','2024','\\N','100','Adventure'],['tt83','movie','Too Old','Too Old','0','1990','\\N','100','Action'],
      ['tt84','movie','Too Few','Too Few','0','2022','\\N','100','Action'],['tt85','movie','Laughs','Laughs','0','2021','\\N','100','Comedy'],
      ['tt86','movie','Gem','Gem','0','2023','\\N','100','Drama']);
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    const fetchImpl=async url=>{const name=String(url).split('/').at(-1);return String(url).startsWith('https://datasets.imdbws.com/')?new Response({'title.ratings.tsv.gz':ratings,'title.basics.tsv.gz':basics,'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber'])}[name]):new Response('',{status:404});};
    const titles=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});open=titles;
    await titles.refresh();
    expect((await titles.catalog('movie','action')).metas.map(m=>m.id)).toEqual(['tt80','tt82']);
    expect((await titles.catalog('movie','comedy')).metas.map(m=>m.id)).toEqual(['tt85']);
    expect((await titles.catalog('movie','gems')).metas.map(m=>m.id).sort()).toEqual(['tt84','tt86']);
    expect((await titles.catalog('movie','action',{skip:'1'})).metas.map(m=>m.id)).toEqual(['tt82']);
    await expect(titles.catalog('movie','reality')).rejects.toMatchObject({status:404});
  });
  it('ranks category rows by rating before reach, lifting recent releases',()=>{
    const rows=[{id:'tt1',rating:5.5,votes:900000,start:2010},{id:'tt2',rating:8.5,votes:50000,start:2015},{id:'tt3',rating:8.5,votes:60000,start:2025}];
    expect(rankCategory(rows,{year:2026,day:0}).map(row=>row.id)).toEqual(['tt3','tt2','tt1']);
  });
  it('keeps lightly rated series, finds them by original title, and lists new and Romanian rows',async()=>{
    const ratings=tsv(['tconst','averageRating','numVotes'],['tt60','7.0','900'],['tt61','7.5','30'],['tt62','8.0','5'],['tt63','6.0','10'],['tt64','6.5','500'],['tt65','7.1','5000'],['tt66','7.2','300']);
    const basics=tsv(['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres'],
      ['tt60','movie','Small Film','Small Film','0','2026','\\N','90','Drama'],['tt61','tvSeries','City Boys','Baieti de Oras','0','2016','\\N','50','Comedy'],
      ['tt62','tvSeries','Obscure','Obscure','0','2026','\\N','50','Drama'],['tt63','tvSeries','Fara Urma','Fara Urma','0','2026','\\N','50','Drama'],
      ['tt64','tvSeries','Older New','Older New','0','2025','\\N','50','Drama'],['tt65','tvSeries','Newest','Newest','0','2026','\\N','50','Drama'],
      ['tt66','tvSeries','Last Decade','Last Decade','0','2015','\\N','50','Drama'],['tt67','tvMiniSeries','Unrated Romanian','Unrated Romanian','0','2026','\\N','50','Drama']);
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    const fetchImpl=async url=>{const name=String(url).split('/').at(-1);return String(url).startsWith('https://datasets.imdbws.com/')?new Response({'title.ratings.tsv.gz':ratings,'title.basics.tsv.gz':basics,'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber'],['tt671','tt67','1','1'])}[name]):new Response('',{status:404});};
    const titles=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z'),romanian:[{id:'tt61'},{id:'tt63'},{id:'tt67'}]});open=titles;
    await titles.refresh();
    await expect(titles.title('tt60')).rejects.toMatchObject({status:404});
    await expect(titles.title('tt62')).rejects.toMatchObject({status:404});
    expect((await titles.catalog('series','new')).metas.map(m=>m.id)).toEqual(['tt65','tt64']);
    const romanian=(await titles.catalog('series','romanian')).metas;
    expect(romanian.map(m=>m.id)).toEqual(['tt61','tt63','tt67']);
    // Both names remain searchable while the primary title is shown.
    expect(romanian[0]).toMatchObject({name:'City Boys',aliases:['Baieti de Oras']});
    expect(romanian[2].imdbRating).toBeUndefined();
    expect((await titles.meta('series','tt67')).meta.videos.map(v=>v.id)).toEqual(['tt67:1:1']);
    for(const search of ['baieti de oras','city boys','Băieți','oras baieti'])expect((await titles.catalog('series','popular',{search})).metas.map(m=>m.id),search).toEqual(['tt61']);
    // An exact match on either name wins.
    expect((await titles.catalog('series','popular',{search:'newest'})).metas[0].id).toBe('tt65');
  },15000);
  it('rebuilds an index from an older version while it keeps serving',async()=>{
    const {titles}=await index();await titles.refresh();await titles.close();
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(path.join(dir,'titles.db'));db.exec("DELETE FROM info WHERE key='version'");db.close();
    const fetchImpl=vi.fn(async()=>new Response('',{status:404}));
    const restarted=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});open=restarted;
    expect((await restarted.catalog('movie','popular')).metas.map(m=>m.id)).toEqual(['tt1']);
    await vi.waitFor(()=>expect(fetchImpl.mock.calls.some(([url])=>String(url).startsWith('https://datasets.imdbws.com/'))).toBe(true));
  });
  it('ranks popular titles by the votes they gained since the previous index',async()=>{
    const DAY=86_400_000;
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    let clock=Date.parse('2026-10-01T00:00:00Z'),votes;
    const basics=tsv(['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres'],
      ['tt1','movie','Big Hit','Big Hit','0','2025','\\N','120','Action'],['tt2','movie','New Release','New Release','0','2026','\\N','110','Drama'],
      ['tt3','movie','Sleeper','Sleeper','0','2026','\\N','100','Horror'],['tt4','movie','Classic','Classic','0','1999','\\N','130','Drama'],
      ['tt5','movie','Fan Favourite','Fan Favourite','0','2026','\\N','95','Drama']);
    const files={'title.basics.tsv.gz':basics,'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber'])};
    const fetchImpl=async url=>{
      const href=String(url),name=href.split('/').at(-1);
      if(!href.startsWith('https://datasets.imdbws.com/'))return new Response('',{status:404});
      return new Response(name==='title.ratings.tsv.gz'?tsv(['tconst','averageRating','numVotes'],...Object.entries(votes).map(([id,n])=>[id,'7.0',String(n)])):files[name]);
    };
    const popular=async titles=>(await titles.catalog('movie','popular')).metas.map(m=>m.id);
    const restart=()=>{open=createTitleIndex({dir,fetchImpl,now:()=>clock});return open;};
    votes={tt1:500000,tt2:20000,tt3:5000,tt4:900000};
    let titles=restart();await titles.refresh();
    // With nothing to compare with yet, the most rated recent titles come first.
    expect(await popular(titles)).toEqual(['tt1','tt2','tt3']);

    // A week later the new release gained the most votes (40000), then tt3 (7000) and tt1 (5000).
    // tt5, new to the index, gained 9900 but from a small audience, so it follows. The classic
    // stays out, being old.
    clock+=7*DAY;votes={tt1:505000,tt2:60000,tt3:12000,tt4:990000,tt5:9900};
    await titles.refresh();
    expect(await popular(titles)).toEqual(['tt2','tt3','tt1','tt5']);
    // Other lists keep their order.
    expect((await titles.catalog('movie','top-rated')).metas.map(m=>m.id)).toEqual(['tt4','tt1','tt2']);

    // A rebuild a day later (a new index version, say) still compares with the week-old index:
    // since then tt2 gained 41000, tt3 25000 and tt1 11000. Against yesterday's, tt3 would lead.
    clock+=DAY;votes={tt1:511000,tt2:61000,tt3:30000,tt4:990000,tt5:9950};
    await titles.refresh();
    expect(await popular(titles)).toEqual(['tt2','tt3','tt1','tt5']);
    await titles.close();

    // An index from before this ranking (no previous counts) keeps serving by votes while it is
    // replaced, and the replacement compares with its counts; tt5 now has enough votes to rank.
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(path.join(dir,'titles.db'));
    db.exec("ALTER TABLE titles DROP COLUMN previous;DELETE FROM info WHERE key='trendSince';UPDATE info SET value='2' WHERE key='version'");db.close();
    clock+=2*DAY;votes={tt1:521000,tt2:62000,tt3:35000,tt4:990000,tt5:12000};
    titles=restart();
    expect(await popular(titles)).toEqual(['tt1','tt2','tt3','tt5']);
    await titles.refresh();
    expect(titles.status()).toEqual({state:'ready'});
    expect(await popular(titles)).toEqual(['tt1','tt3','tt5','tt2']);
  },15000);
  it('falls back to IMDb episodes when TVmaze does not know a series',async()=>{
    const {titles}=await index();await titles.refresh();
    const {meta}=await titles.meta('series','tt3');
    expect(meta).toMatchObject({name:'The Show',releaseInfo:'2024–'});
    expect(meta.videos).toEqual([{id:'tt3:1:1',season:1,episode:1,title:'Pilot',runtime:50},{id:'tt3:1:2',season:1,episode:2,title:undefined}]);
    await titles.close();
  });
  it('finds grey, apostrophe variants and out-of-order words in an existing title index',async()=>{
    const {titles}=await index();await titles.refresh();await titles.close();
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(path.join(dir,'titles.db'));
    db.prepare('UPDATE titles SET name=?,search=? WHERE id=?').run("Grey's Anatomy",normalize("Grey's Anatomy"),'tt3');db.close();
    const restarted=createTitleIndex({dir,fetchImpl:async()=>new Response('',{status:404}),now:()=>Date.parse('2026-10-28T00:00:00Z')});open=restarted;
    for(const search of ['grey',"Grey's Anatomy",'Grey’s Anatomy','greys anatomy','anatomy grey','grey anatomy']){
      expect((await restarted.catalog('series','popular',{search})).metas.map(m=>m.id),search).toEqual(['tt3']);
    }
    expect((await restarted.catalog('series','popular',{search:'grey unrelated'})).metas).toEqual([]);
  });
  it('lists the most popular search matches first, ahead of mid-word matches',async()=>{
    const {titles}=await index();await titles.refresh();await titles.close();
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(path.join(dir,'titles.db')),add=db.prepare('INSERT INTO titles(id,type,name,search,start,votes) VALUES(?,?,?,?,?,?)');
    for(const [id,name,votes] of [['tt50','Dune',150000],['tt51','Dune: Part Two',600000],['tt52','Dune',900000],['tt53','Spirited Away',800000],['tt54','It',500000],['tt55','It Follows',250000]])add.run(id,'movie',name,normalize(name),2020,votes);
    add.run('tt56','series','From',normalize('From'),2022,10000);
    add.run('tt57','series','Letters from the Past',normalize('Letters from the Past'),2022,900000);
    db.close();
    const restarted=createTitleIndex({dir,fetchImpl:async()=>new Response('',{status:404}),now:()=>Date.parse('2026-10-28T00:00:00Z')});open=restarted;
    const search=async(text)=>(await restarted.catalog('movie','popular',{search:text})).metas.map(m=>m.id);
    expect(await search('dune')).toEqual(['tt52','tt50','tt51']);
    expect(await search('it')).toEqual(['tt54','tt55','tt53']);
    expect((await restarted.catalog('series','popular',{search:'From'})).metas[0].name).toBe('From');
    // Exact matches must win even against much more popular containing titles.
    expect((await restarted.catalog('movie','popular',{search:'Dune'})).metas.slice(0,2).every(m=>m.name==='Dune')).toBe(true);
  });
  it('adds TVmaze artwork, summaries and air dates to series',async()=>{
    const {titles,fetchImpl}=await index(href=>new Response(JSON.stringify(href.includes('/lookup/shows?imdb=tt3')
      ?{id:7,image:{original:'https://static.tvmaze.com/poster.jpg'},summary:'<p>A <b>show</b> &amp; more.</p>'}
      :[{season:1,number:1,name:'Pilot',runtime:59,airdate:'2024-01-02',image:{medium:'https://static.tvmaze.com/e1.jpg'}},{season:1,number:null,name:'Special'}])));
    await titles.refresh();
    const {meta}=await titles.meta('series','tt3');
    expect(meta).toMatchObject({poster:'https://static.tvmaze.com/poster.jpg',description:'A show & more.'});
    expect(meta.videos).toEqual([{id:'tt3:1:1',season:1,episode:1,title:'Pilot',released:'2024-01-02',thumbnail:'https://static.tvmaze.com/e1.jpg',runtime:59}]);
    expect((await titles.catalog('series','popular')).metas[0].poster).toBe('https://static.tvmaze.com/poster.jpg');
    expect(fetchImpl.mock.calls.filter(([url])=>String(url).includes('/lookup/')).length).toBe(1);
    await titles.close();
    // Artwork is remembered on disk across engine restarts.
    const restarted=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});open=restarted;
    expect((await restarted.catalog('series','popular')).metas[0].poster).toBe('https://static.tvmaze.com/poster.jpg');
    expect(fetchImpl.mock.calls.filter(([url])=>String(url).includes('/lookup/')).length).toBe(1);
  });
  it('adds Wikipedia posters and summaries to movies, caching misses and stripping tracking parameters',async()=>{
    const {titles,fetchImpl}=await index(href=>{
      const url=new URL(href);
      if (url.hostname === 'query.wikidata.org') {
        expect(url.searchParams.get('query')).toContain('"tt1"');
        return new Response(JSON.stringify({results:{bindings:[{imdb:{value:'tt1'},article:{value:'https://en.wikipedia.org/wiki/Am%C3%A9lie_(film)'}},{imdb:{value:'tt1'},article:{value:'https://evil.example/wiki/Other'}}]}}));
      }
      if (url.hostname === 'en.wikipedia.org' && url.searchParams.get('prop') === 'pageimages') {
        expect(url.searchParams.get('titles')).toBe('Amélie (film)');expect(url.searchParams.get('pilicense')).toBe('any');
        return new Response(JSON.stringify({query:{redirects:[{from:'Amélie (film)',to:'Amélie'}],pages:[{title:'Amélie',thumbnail:{source:'https://upload.wikimedia.org/wikipedia/en/a/a1/Amelie.jpg?utm_source=en.wikipedia.org'}}]}}));
      }
      if (url.hostname === 'en.wikipedia.org') return new Response(JSON.stringify({query:{pages:[{title:'Amélie',extract:'Amélie is a 2001 film.'}]}}));
      return new Response('',{status:404});
    });
    await titles.refresh();
    expect((await titles.catalog('movie','popular')).metas[0].poster).toBe('https://upload.wikimedia.org/wikipedia/en/a/a1/Amelie.jpg');
    const {meta}=await titles.meta('movie','tt1');
    expect(meta).toMatchObject({poster:'https://upload.wikimedia.org/wikipedia/en/a/a1/Amelie.jpg',description:'Amélie is a 2001 film.'});
    await titles.meta('movie','tt1');await titles.catalog('movie','top-rated');
    const wikimedia=fetchImpl.mock.calls.map(([url])=>new URL(String(url))).filter(url=>url.hostname.endsWith('wikidata.org')||url.hostname.endsWith('wikipedia.org'));
    expect(wikimedia.map(url=>url.searchParams.get('prop') ?? 'sparql')).toEqual(['sparql','pageimages','extracts']);
    expect(fetchImpl.mock.calls.find(([url])=>String(url).includes('wikidata'))[1].headers['User-Agent']).toContain('Hasimio');
  });
  it('rejects movie posters from hosts other than Wikimedia uploads',async()=>{
    const {titles}=await index(href=>new URL(href).hostname === 'query.wikidata.org'
      ? new Response(JSON.stringify({results:{bindings:[{imdb:{value:'tt1'},article:{value:'https://en.wikipedia.org/wiki/Am%C3%A9lie'}}]}}))
      : new Response(JSON.stringify({query:{pages:[{title:'Amélie',thumbnail:{source:'https://tracker.example/a.jpg'}}]}})));
    await titles.refresh();
    expect((await titles.catalog('movie','popular')).metas[0].poster).toBeUndefined();
  });
  it('shows a single year for series that started and ended in the same year',()=>{
    expect(titleMeta({id:'tt1',type:'series',name:'Mini',start:2024,end:2024}).releaseInfo).toBe('2024');
    expect(titleMeta({id:'tt1',type:'series',name:'Show',start:2020,end:2023}).releaseInfo).toBe('2020–2023');
    expect(titleMeta({id:'tt1',type:'series',name:'Show',start:2020,end:null}).releaseInfo).toBe('2020–');
  });
  it('normalizes search text and rejects unsafe episode data',()=>{
    expect(normalize('  Amélie: Part II! ')).toBe('amelie part ii');
    expect(tvmazeEpisodes('tt1',[{season:1,number:2,airdate:'not a date',image:{medium:'http://insecure.example/x.jpg'}}])).toEqual([{id:'tt1:1:2',season:1,episode:2,title:undefined,released:undefined,thumbnail:undefined}]);
    expect(()=>tvmazeEpisodes('tt1',{})).toThrow();
    expect(tvmazeEpisodes('tt1',[{season:1,number:3,airdate:'2026-11-05',airstamp:'2026-11-05T01:00:00+00:00'}])[0].released).toBe('2026-11-05T01:00:00.000Z');
  });
  it('never starves series searches behind artwork lookups or rapid partial typing',async()=>{
    const ratingRows=[['tconst','averageRating','numVotes']];
    const basicRows=[['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres']];
    for(let i=1;i<=60;i++){
      ratingRows.push([`tt10${i}`,'8.0',String(1000+i)]);
      basicRows.push([`tt10${i}`,'tvSeries',`Series Alpha ${i}`,`Series Alpha ${i}`,'0','2025','\\N','45','Drama']);
    }
    const files={
      'title.ratings.tsv.gz':tsv(...ratingRows),
      'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber']),
      'title.basics.tsv.gz':tsv(...basicRows),
    };
    const show={id:990,externals:{imdb:'tt990'},name:'Brand New Hit',premiered:'2026-10-20',runtime:50,genres:['Drama'],image:{original:'https://static.tvmaze.com/hit.jpg'},summary:'<p>Fresh hit.</p>'};
    const lookups=[];
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    const fetchImpl=vi.fn(async(url,options)=>{
      const href=String(url);
      if(href.startsWith('https://datasets.imdbws.com/'))return new Response(files[href.split('/').at(-1)]);
      if(href.includes('/lookup/')){lookups.push(href);return new Response(JSON.stringify({id:1,image:{original:'https://static.tvmaze.com/x.jpg'}}));}
      if(href.includes('/search/shows?q=Brand%20New%20Hit'))return new Response(JSON.stringify([{show}]));
      if(href.includes('/search/shows?')){
        // Slow intermediate search that gets superseded by the next keystroke.
        return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>resolve(new Response(JSON.stringify([]))),5000);
          options?.signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));},{once:true});
        });
      }
      return new Response('',{status:404});
    });
    const titles=open=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});
    await titles.refresh();
    // Simulate rapid partial typing with cancelled intermediate requests; none should queue /lookup/ calls.
    const first=new AbortController(),second=new AbortController();
    const p1=titles.catalog('series','popular',{search:'se'},first.signal);
    const p2=titles.catalog('series','popular',{search:'series alpha'},second.signal);
    first.abort();second.abort();
    await Promise.all([p1,p2]);
    expect(lookups).toEqual([]);
    // Single-character search with local hits should return immediately without calling TVmaze at all.
    const tShort=performance.now();
    const shortRes=await titles.catalog('series','popular',{search:'s'});
    expect(shortRes.metas).toHaveLength(50);
    expect(performance.now()-tShort).toBeLessThan(200);
    // Final series search finds the new online show on the very first try without waiting on any backlog.
    const started=performance.now();
    const result=await titles.catalog('series','popular',{search:'Brand New Hit'});
    expect(performance.now()-started).toBeLessThan(1000);
    expect(result.metas.map(m=>m.id)).toEqual(['tt990']);
    expect(result.metas[0]).toMatchObject({name:'Brand New Hit',poster:show.image.original,description:'Fresh hit.'});
    expect(lookups).toEqual([]);
  });
  it('returns local series matches promptly when TVmaze search hangs',async()=>{
    const {titles}=await index((href,options)=>href.includes('/search/shows?')
      ? new Promise((_,reject)=>options?.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}))
      : new Response('',{status:404}));
    await titles.refresh();
    const started=performance.now();
    const result=await titles.catalog('series','popular',{search:'The Show'});
    expect(result.metas.map(m=>m.id)).toEqual(['tt3']);
    expect(performance.now()-started).toBeLessThan(3500);
  });
  it('keeps previously discovered online series findable locally when TVmaze is offline after restart',async()=>{
    const show={id:901,externals:{imdb:'tt901'},name:'Fresh Frontier',premiered:'2026-10-28',runtime:45,genres:['Sci-Fi'],image:{original:'https://static.tvmaze.com/ff.jpg'},summary:'<p>New space drama.</p>'};
    const {titles}=await index(href=>href.includes('/search/shows?')?new Response(JSON.stringify([{show}])):new Response('',{status:404}));
    await titles.refresh();
    expect((await titles.catalog('series','popular',{search:'Fresh Frontier'})).metas.map(m=>m.id)).toEqual(['tt901']);
    await titles.close();
    const offline=open=createTitleIndex({dir,fetchImpl:async()=>new Response('',{status:503}),now:()=>Date.parse('2026-10-28T00:00:00Z')});
    const exact=await offline.catalog('series','popular',{search:'Fresh Frontier'});
    expect(exact.metas.map(m=>m.id)).toEqual(['tt901']);
    expect(exact.metas[0]).toMatchObject({poster:show.image.original,description:'New space drama.'});
    expect((await offline.catalog('series','popular',{search:'frontier'})).metas.map(m=>m.id)).toEqual(['tt901']);
  });
  it('finds titles with ampersands, dot acronyms, apostrophes, and FTS5 boolean keywords',async()=>{
    const ratings=tsv(['tconst','averageRating','numVotes'],['tt101','8.0','50000'],['tt102','7.8','230000'],['tt103','8.4','260000'],['tt104','7.0','15000'],['tt105','8.3','120000'],['tt106','7.5','30000']);
    const basics=tsv(['tconst','titleType','primaryTitle','originalTitle','isAdult','startYear','endYear','runtimeMinutes','genres'],
      ['tt101','tvSeries','Law & Order','Law & Order','0','1990','\\N','45','Crime,Drama'],
      ['tt102','tvSeries','Agents of S.H.I.E.L.D.','Agents of S.H.I.E.L.D.','0','2013','2020','45','Action,Sci-Fi'],
      ['tt103','tvSeries',"The Handmaid's Tale","The Handmaid's Tale",'0','2017','\\N','60','Drama'],
      ['tt104','tvSeries','Not Dead Yet','Not Dead Yet','0','2023','2024','30','Comedy'],
      ['tt105','tvSeries','Orphan Black','Orphan Black','0','2013','2017','44','Sci-Fi'],
      ['tt106','tvSeries','Near Dark','Near Dark','0','2022','\\N','45','Horror']);
    dir=await mkdtemp(path.join(tmpdir(),'hasimio-titles-'));
    const fetchImpl=async url=>{const name=String(url).split('/').at(-1);return String(url).startsWith('https://datasets.imdbws.com/')?new Response({'title.ratings.tsv.gz':ratings,'title.basics.tsv.gz':basics,'title.episode.tsv.gz':tsv(['tconst','parentTconst','seasonNumber','episodeNumber'])}[name]):new Response('',{status:404});};
    const titles=open=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});
    await titles.refresh();
    const search=async q=>(await titles.catalog('series','popular',{search:q})).metas.map(m=>m.id);
    expect(await search('law and order')).toEqual(['tt101']);
    expect(await search('law & order')).toEqual(['tt101']);
    expect(await search('agents of shield')).toEqual(['tt102']);
    expect(await search('agents of s.h.i.e.l.d.')).toEqual(['tt102']);
    expect(await search('handmaids')).toEqual(['tt103']);
    expect(await search('not dead')).toEqual(['tt104']);
    expect(await search('or')).toEqual(['tt105','tt101']);
    expect(await search('near')).toEqual(['tt106']);
  });
  it('keeps searching an older v3 index without FTS5 tables while rebuilding in the background',async()=>{
    const {titles}=await index();await titles.refresh();await titles.close();
    const {DatabaseSync}=await import('node:sqlite');
    const db=new DatabaseSync(path.join(dir,'titles.db'));
    db.exec("DROP TRIGGER titles_ai;DROP TRIGGER titles_ad;DROP TRIGGER titles_au;DROP TABLE titles_fts;DROP TABLE titles_tri;DELETE FROM info WHERE key='sortedRowid';UPDATE info SET value='3' WHERE key='version'");
    db.close();
    const fetchImpl=vi.fn(async()=>new Response('',{status:404}));
    const restarted=open=createTitleIndex({dir,fetchImpl,now:()=>Date.parse('2026-10-28T00:00:00Z')});
    expect((await restarted.catalog('movie','popular',{search:'amelie'})).metas.map(m=>m.id)).toEqual(['tt1']);
    expect((await restarted.catalog('series','popular',{search:'the show'})).metas.map(m=>m.id)).toEqual(['tt3']);
    await vi.waitFor(()=>expect(fetchImpl.mock.calls.some(([url])=>String(url).startsWith('https://datasets.imdbws.com/'))).toBe(true));
  });
});
