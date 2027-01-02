import {describe,expect,it} from 'vitest';
import {projectLibrary,inLibraryView} from './library-view';
import {reconcile,type Mapping,type Snapshot} from './trakt-sync';
import type {Meta} from './media';
import type {ProgressMap} from './playback-progress';

const movie=(id:string,name=id):Meta=>({type:'movie',id,name});
const series:Meta={type:'series',id:'tt20',name:'A show',videos:[1,2].map(n=>({id:'tt20:1:'+n,season:1,episode:n}))};
const p=(titleKey:string,videoId:string,completed=true)=>({titleKey,videoId,completed,position:completed?100:10,duration:100,updatedAt:123});
const film=movie('tt10'),later=movie('tt12'),notSaved=movie('tt13');
const blank:Snapshot={movies:[],shows:[],playback:[],watch:[]};

describe('read-only unified Library',()=>{
 it('excludes unrelated metadata, incomplete zero positions, and duplicate matches across sources but not unrelated same-name works',()=>{
  const seen=movie('tt99',film.name);
  const items=projectLibrary([film,later,film],{'movie:tt10':p('movie:tt10','tt10'),'movie:tt99':p('movie:tt99','tt99'),
    'movie:tt13':{...p('movie:tt13','tt13',false),position:0}},[film,later,seen,notSaved]);
  expect(items.map(i=>i.meta.id).sort()).toEqual(['tt10','tt12','tt99']);
  expect(items.filter(i=>i.saved)).toHaveLength(2); expect(items.filter(i=>i.finished)).toHaveLength(2);
 });
 it('separates watched episodes, unfinished shows, completed shows, and paused movies',()=>{
  const history:ProgressMap={'series:tt20:1:1':p('series:tt20','tt20:1:1'),'movie:tt10':p('movie:tt10','tt10',false)};
  const list=(meta=series)=>projectLibrary([later],history,[film,meta]);
  const ids=(status:Parameters<typeof inLibraryView>[1])=>list().filter(i=>inLibraryView(i,status)).map(i=>i.meta.id).sort();
  expect(ids('all')).toEqual(['tt10','tt12','tt20']); expect(ids('saved')).toEqual(['tt12']);
  expect(ids('watching')).toEqual(['tt10','tt20']);expect(ids('watched')).toEqual(['tt20']);
  expect(ids('unstarted')).toEqual(['tt12']);expect(ids('finished')).toEqual([]);
  history['series:tt20:1:2']=p('series:tt20','tt20:1:2');
  expect(ids('finished')).toEqual(['tt20']);
  expect(list({...series,metadataPartial:true}).filter(i=>i.finished)).toHaveLength(0);
 });
 it('never promotes an absent episode list or a caught-up show with future episodes to finished',()=>{
  const history={'series:tt20:1:1':p('series:tt20','tt20:1:1')};
  expect(projectLibrary([],history,[{...series,videos:[]}])[0].finished).toBe(false);
  expect(projectLibrary([],history,[{...series,videos:[series.videos![0],{...series.videos![1],released:'2099-01-01'}]}])[0].finished).toBe(false);
 });
 it('shows missing metadata and recognizes the parent of legacy IMDb and Kitsu episode keys',()=>{
  const event={completed:true,position:100,duration:100,updatedAt:123};
  const items=projectLibrary([],{'series:tt999:1:1':event,'series:tt999:1:3':event,'series:kitsu:53:1':event},[]);
  expect(items.map(i=>i.meta.id).sort()).toEqual(['kitsu:53','tt999']);
  expect(items.every(i=>i.meta.name.includes(i.meta.id)&&i.watched&&!i.finished)).toBe(true);
 });
 it('merges explicitly mapped anime titles and seasons without mistaking a finished Kitsu season for a finished series',()=>{
  const anime:Meta={id:'kitsu:42',type:'series',name:'Season one',category:'anime',videos:[{id:'kitsu:42:1',season:1,episode:1}]};
  const map:Mapping[]=[{kitsu:anime.id,imdb:series.id,movie:false,season:1,offset:0}];
  const history={'series:kitsu:42:1':p('series:kitsu:42','kitsu:42:1')};
  const items=projectLibrary([series],history,[series,anime],map);
  expect(items).toHaveLength(1);expect(items[0]).toMatchObject({saved:true,watched:true,finished:false,meta:{id:'tt20'}});
  expect(projectLibrary([],history,[anime],map)[0].finished).toBe(false);
  expect(projectLibrary([series],{...history,'series:tt20:1:2':p('series:tt20','tt20:1:2')},[series,anime],map)[0].finished).toBe(true);
 });
 it('can project over 65 saved + more than 500 historical titles, never sending a history-only card to the remote Watchlist',()=>{
  const list=Array.from({length:65},(_,n)=>movie('tt'+(n+100)));
  const known=Array.from({length:1200},(_,n)=>movie('tt'+(n+1000)));
  const history=Object.fromEntries(known.map(m=>['movie:'+m.id,p('movie:'+m.id,m.id)]));
  const remote={...blank,watch:list.map(m=>({movie:{title:m.name,ids:{imdb:m.id}}}))};
  const before=JSON.stringify([list,history]);
  const rows=projectLibrary(list,history,known);expect(rows.length).toBe(1265);
  expect(rows.filter(i=>inLibraryView(i,'finished')).length).toBe(1200);
  expect(JSON.stringify([list,history])).toBe(before);
  const next=reconcile(remote,list,history,[],{});expect(next.add).toEqual([]);expect(next.remove).toEqual([]);
 });
});
it('displays distinct titles in collection + personal lists without adding them to Watch later',()=>{
  const membership={kind:'list' as const,status:'verified' as const,unmatched:0};
  const items=projectLibrary([film],{'movie:tt10':p('movie:tt10','tt10')},[],[],[
    {...membership,key:'collection',kind:'collection',name:'Collection',titles:[film,later]},
    {...membership,key:'list:1',name:'Favorites',titles:[film,notSaved,notSaved]},
    {...membership,key:'list:2',name:'Second list',status:'stale',titles:[notSaved]},
  ]);
  expect(items).toHaveLength(3);expect(items.filter(m=>m.saved)).toHaveLength(1);
  expect([...items.find(i=>i.meta.id===notSaved.id)!.sourceKeys]).toEqual(['list:1','list:2']);
  expect(items.filter(i=>i.sourceKeys.has('collection')&&inLibraryView(i,'finished')).map(i=>i.meta.id)).toEqual([film.id]);
});

it('keeps unmatched Trakt-only viewing history discoverable, without inventing a watch state',()=>{
  const unknown=movie('trakt:movie:44','Unmatched film');
  const source={key:'coreUnmatched',name:'Unmatched from Trakt',kind:'unmatched' as const,status:'verified' as const,titles:[unknown],unmatched:1};
  const item=projectLibrary([],{},[],[],[source])[0];
  expect(inLibraryView(item,'all')).toBe(true);
  for(const status of ['saved','watching','watched','finished','unstarted'] as const)expect(inLibraryView(item,status)).toBe(false);
  expect(item.sourceKeys.has(source.key)).toBe(true);
});

it('uses only verified Trakt display-only observations, without adding Watch later membership or synthetic progress',()=>{
  const unknown=movie('trakt:movie:44','Unmatched film');
  const source={key:'coreUnmatched',name:'Unmatched from Trakt',kind:'unmatched' as const,status:'verified' as const,titles:[unknown],unmatched:1,
    observations:[{id:unknown.id,type:'movie' as const,watched:true as const,watchLater:true as const}]};
  const item=projectLibrary([],{},[],[],[source])[0];
  expect(inLibraryView(item,'saved')).toBe(true);
  expect(inLibraryView(item,'watched')).toBe(true);
  expect(inLibraryView(item,'finished')).toBe(true);
  expect(item.saved).toBe(false);expect(item.remoteWatchLater).toBe(true);
  const stale=projectLibrary([],{},[],[],[{...source,status:'stale'}])[0];
  expect(inLibraryView(stale,'watched')).toBe(false);expect(inLibraryView(stale,'unstarted')).toBe(false);
});

describe('cross-provider title families keep exact episode history',()=>{
 const tv=(id:string,name:string,releaseInfo:string,extra:Partial<Meta>={}):Meta=>({id,name,releaseInfo,type:'series',...extra});
 const anime=(id:string,name:string,releaseInfo:string,extra:Partial<Meta>={}):Meta=>tv(id,name,releaseInfo,{category:'anime',animeFormat:'TV',...extra});
 it.each([
  ['The Apothecary Diaries','2023','tt26743760','kitsu:47083','kitsu:48649'],
  ['Lord of Mysteries','2025','tt28618556','kitsu:48233',undefined],
  ['SPY x FAMILY','2022','tt13706018','kitsu:45398','kitsu:45619'],
 ])('unifies %s without rewriting provider episode IDs or watchlist storage',(name,year,imdb,kitsu,part)=>{
  const local=anime(kitsu,name,year,{videos:[1,2].map(n=>({id:kitsu+':'+n,episode:n,season:1}))});
  const remote=tv(imdb,name,year,{metadataPartial:true});
  const other=part?anime(part,name+' Season 2',String(Number(year)+1),{seasonLabel:'Season 2'}):undefined;
  const paused={...p('series:'+imdb,imdb+':1:59',false),position:1060,duration:1440,updatedAt:124};
  const history:ProgressMap={['series:'+kitsu+':1']:p('series:'+kitsu,kitsu+':1'),['series:'+kitsu+':2']:p('series:'+kitsu,kitsu+':2'),['series:'+imdb+':1:59']:paused};
  if(other)history['series:'+other.id+':1']=p('series:'+other.id,other.id+':1');
  const list=[local],known=[local,remote,...(other?[other]:[])],before=JSON.stringify([list,history]);
  const rows=projectLibrary(list,history,known);expect(rows).toHaveLength(1);
  const item=rows[0];expect(item.meta.id).toBe(imdb);expect(item.anime).toBe(true);
  expect(item.resume).toMatchObject({recordKey:'series:'+imdb+':1:59',videoId:imdb+':1:59',progress:{position:1060,duration:1440,completed:false}});
  expect(item.savedMembers.map(m=>m.id)).toEqual([kitsu]);expect(item.watched).toBe(true);expect(item.watching).toBe(true);expect(item.finished).toBe(false);
  expect(JSON.stringify([list,history])).toBe(before);
 });
 it('merges general exact series and animated film names across providers with verified year, not just known examples',()=>{
  const base=anime('kitsu:611','A New Mystery','2025'),remote=tv('tt611','A New Mystery','2025',{genres:['Animation']});
  const sequel=anime('kitsu:612','A New Mystery Season 2','2026',{seasonLabel:'Season 2'});
  const film1={...anime('kitsu:613','A New Feature','2024'),type:'movie'},film2={...movie('tt613','A New Feature'),releaseInfo:'2024',genres:['Animation']};
  const ambiguous=[base,remote,sequel,film1,film2];const out=projectLibrary(ambiguous,{},ambiguous);
  expect(out).toHaveLength(2);expect(out.find(x=>x.meta.type==='series')?.memberKeys.size).toBe(3);
  const partial=tv('tt614','Another New Mystery','2026',{metadataPartial:true});
  expect(projectLibrary([partial,anime('kitsu:614',partial.name,'2026')],{},[])).toHaveLength(1);
 });
 it('retains different years, same-name remakes, genres and media types, and ambiguous same-year IDs',()=>{
  const separate=[
   tv('tt1632701','Suits','2011–2019'),tv('tt8084058','Suits','2018'),
   tv('tt0318871','Berserk','1997',{genres:['Animation']}),anime('kitsu:617','Berserk','2016'),tv('tt5847454','Berserk','2016',{genres:['Animation']}),
   anime('kitsu:618','Same Name','2025'),tv('tt618','Same Name','2025',{genres:['Drama']}),movie('tt619','Same Name'),
   anime('kitsu:620','A Shared Name','2025'),tv('tt620','A Shared Name','2025',{genres:['Animation']}),tv('tt621','A Shared Name','2025',{genres:['Animation']}),
   anime('kitsu:622','Different Name','2024'),anime('kitsu:623','Different Name','2024'),anime('kitsu:624','Different Name Season 2','2025',{seasonLabel:'Season 2'}),
   {...anime('kitsu:625','A Shared Name','2025'),animeFormat:'special'},
  ];
  const out=projectLibrary(separate,{},separate);
  // Only 2016 Berserk representations merge. Distinct adaptations remain.
  expect(out).toHaveLength(separate.length-1);
  expect(out.filter(row=>row.meta.name==='Suits')).toHaveLength(2);
  expect(out.filter(row=>row.meta.name==='Berserk')).toHaveLength(2);
 });
 it('does not bridge a title to a different IMDb identity once its parent was explicitly verified',()=>{
  const existing=anime('kitsu:47770','A Unique Series','2025',{imdbIds:['tt47770']});
  const competing=tv('tt47771','A Unique Series','2025',{genres:['Animation']});
  expect(projectLibrary([existing,competing],{},[])).toHaveLength(2);
 });
 it('links Trakt-only identifiers to catalog titles only from an unconflicting asserted parent ID',()=>{
  const known=movie('tt1001','Collected movie'),fallback=movie('trakt:movie:501','Collected movie');
  const category:Parameters<typeof projectLibrary>[4]=[{key:'collection',name:'Collection',kind:'collection',status:'verified',titles:[fallback],unmatched:0,members:[{kind:'movie',titleId:'tt1001',parentTrakt:501}]}];
  expect(projectLibrary([known],{},[],[],category)).toHaveLength(1);
  category[0].members=[...category[0].members!,{kind:'movie',titleId:'tt1002',parentTrakt:501}];
  expect(projectLibrary([known],{},[],[],category)).toHaveLength(2);
 });
});
