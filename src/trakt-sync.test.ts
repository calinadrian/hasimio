import {describe,it,expect} from 'vitest';
import {reconcile,auditTrakt,unmatchedTraktTitles,verifiedTraktCheckpoint,identify,historyPayload,listPayload,type Snapshot} from './trakt-sync';
const blank:Snapshot={movies:[],shows:[],playback:[],watch:[]};
const movie={ids:{imdb:'tt100'},title:'A',runtime:100},show={ids:{imdb:'tt200'},title:'B'};
const library=[{id:'tt100',type:'movie',name:'A'}];
const at=Date.parse('2026-01-01T00:00:00Z'),time=new Date(at).toISOString();
const entry={updatedAt:at,duration:6000,position:1200,completed:false};
const links=[{imdb:'tt200',kitsu:'kitsu:48233',season:1,offset:12,movie:false}];
describe('Trakt sync',()=>{
 it('merges watchlists initially and only propagates removals after a baseline',()=>{
  const plan=reconcile({...blank,watch:[{show}]},library,{},[],{});
  expect(plan.add).toEqual(['movie:tt100']);expect(plan.imported[0].id).toBe('tt200');
  expect(listPayload(plan.add)).toEqual({movies:[{ids:{imdb:'tt100'}}],shows:[]});
  const next=reconcile({...blank,watch:[{show}]},library,{},[],plan.checkpoint);
  expect(next.remove).toEqual(['series:tt200']);expect(next.keep(library[0])).toBe(false);
  expect(next.keep({id:'kitsu:4',name:'Local',type:'series'})).toBe(true);
 });
 it('imports only newer progress and leaves playing videos alone',()=>{
  const data={...blank,playback:[{movie,progress:40,paused_at:time}]};
  const key='movie:tt100',history={[key]:{...entry,updatedAt:at-100}};
  const result=reconcile(data,[],history,[],{});
  expect(result.incoming[key].position).toBe(2400);expect(result.paused).toEqual([]);
  expect(reconcile(data,[],history,[],{},key).incoming).toEqual({});
  expect(reconcile(data,[],result.incoming,[],result.checkpoint).paused).toEqual([]);
  expect(reconcile(data,[],{[key]:{...entry,updatedAt:at+10}},[],{}).paused).toEqual([{id:'tt100',progress:20}]);
 });
 it('maps a Kitsu season in both directions without guessing unknown episodes',()=>{
  const key='series:kitsu:48233:1';
  const remote={...blank,shows:[{show,seasons:[{number:1,episodes:[{number:13,last_watched_at:time}]}]}]};
  expect(identify(key,[])).toBeUndefined();
  expect(identify(key,links)).toEqual({id:'tt200',season:1,episode:13});
  const result=reconcile(remote,[],{},links,{});
  expect(result.incoming[key].completed).toBe(true);
  expect(reconcile(remote,[],result.incoming,links,{}).completed).toEqual([]);
  const outbound=reconcile(blank,[],result.incoming,links,{});
  expect(historyPayload(outbound.completed).shows).toEqual([{ids:{imdb:'tt200'},seasons:[{number:1,episodes:[{number:13,watched_at:time}]}]}]);
 });
 it('does not re-send previously synced history, specials or reset positions',()=>{
  const history={'series:tt200:0:1':{...entry,completed:true},'movie:tt100':{...entry,position:0}};
  const first=reconcile(blank,[],history,[],{});
  expect(first.completed).toHaveLength(1);expect(first.paused).toHaveLength(0);
  expect(reconcile(blank,[],history,[],first.checkpoint).completed).toHaveLength(0);
 });
 it('prefers newer rewatch progress over old completed history',()=>{
  const data={...blank,movies:[{movie,last_watched_at:time}],playback:[{movie,progress:35,paused_at:new Date(at+1000).toISOString()}]};
  expect(reconcile(data,[],{},[],{}).incoming['movie:tt100'].position).toBe(2100);
 });
});
it('sends one watch for two local representations and respects newer remote playback',()=>{
  const keys=['series:tt200:1:13','series:kitsu:48233:1'];
  const old={[keys[0]]:{...entry,completed:true},[keys[1]]:{...entry,updatedAt:at+10,completed:true}};
  const next=reconcile(blank,[],old,links,{});
  expect(next.completed).toHaveLength(1);
  expect(next.completed[0].at).toBe(at+10);
  const remote={...blank,playback:[{show,episode:{season:1,number:13,runtime:28},paused_at:new Date(at+100).toISOString(),progress:55}]};
  const merged=reconcile(remote,[],{[keys[0]]:entry},links,{});
  expect(merged.incoming[keys[1]].position).toBeCloseTo(924);
  expect(merged.paused).toHaveLength(0);
});

describe('partial Trakt season progress',()=>{
 it.each([undefined,null,{},'not seasons'])('does not silently treat an invalid seasons field as unwatched',seasons=>{
   const malformed={...blank,shows:[{show,seasons}]} as unknown as Snapshot;
   const history={'series:tt200:1:1':{...entry,completed:true}};
   const checkpoint={watch:['movie:tt100'],sent:{'series:tt200:1:1':at-1}};
   const before=JSON.stringify({history,checkpoint,library});
   expect(()=>reconcile(malformed,library,history,[],checkpoint)).toThrow('incomplete season history');
   expect(JSON.stringify({history,checkpoint,library})).toBe(before);
 });
 it.each([{},null,{number:1,episodes:null},{number:1,episodes:[null]},
   {number:1,episodes:[{number:2,plays:1,last_watched_at:null}]}])('rejects malformed nested progress before planning writes',season=>{
   const malformed={...blank,shows:[{show,seasons:[season]}]} as unknown as Snapshot;
   expect(()=>reconcile(malformed,[],{},[],{})).toThrow('incomplete season history');
 });
 it('imports watched specials, ignores unplayed episodes, and accepts genuinely empty arrays',()=>{
   const snapshot={...blank,shows:[{show,seasons:[{number:0,episodes:[
     {number:1,plays:1,last_watched_at:time},{number:2,plays:0,last_watched_at:time}
   ]},{number:1,episodes:[]}]},{show,seasons:[]}]};
   const plan=reconcile(snapshot,[],{},[],{});
   expect(Object.keys(plan.incoming)).toEqual(['series:tt200:0:1']);
   expect(plan.incoming['series:tt200:0:1'].completed).toBe(true);
 });
});


describe('unidentified watchlist rows protect the established two-way baseline',()=>{
 const later={id:'tt300',type:'movie',name:'Later'},newMovie={ids:{imdb:'tt400'},title:'New'};
 const old={watch:['movie:tt100','series:tt200']};
 it.each([{movie:{ids:{},title:'Previously known'}},{movie:{ids:{imdb:'tt100'},title:''}}])('keeps absence-based changes paused until unmatched rows are resolved',invalid=>{
   const snapshot={...blank,watch:[invalid,{show},{movie:newMovie},{movie:newMovie}]};
   const local=[...library,later];
   const plan=reconcile(snapshot,local,{},[],old);
   expect(plan.watchlistVerified).toBe(false);
   expect(plan.add).toEqual([]);expect(plan.remove).toEqual([]);expect([...plan.drop]).toEqual([]);
   expect(plan.imported.map(t=>t.id)).toEqual(['tt400']);
   expect(plan.checkpoint.watch).toEqual(['movie:tt100','series:tt200','movie:tt400']);
   const next=reconcile({...blank,watch:[{show},{movie:newMovie}]},[...local,...plan.imported],{},[],plan.checkpoint);
   expect(next.watchlistVerified).toBe(true);
   expect([...next.drop]).toEqual(['movie:tt100']);expect(next.remove).toEqual(['series:tt200']);expect(next.add).toEqual(['movie:tt300']);
 });
 it('does not confuse harmless duplicate identified rows with missing identifiers',()=>{
   const plan=reconcile({...blank,watch:[{show},{show}]},library,{},[],old);
   expect(plan.watchlistVerified).toBe(true);expect([...plan.drop]).toEqual(['movie:tt100']);expect(plan.remove).toEqual(['series:tt200']);
 });
});

describe('Trakt completion audit uses only counts and verified local records',()=>{
 const otherMovie={ids:{imdb:'tt301',trakt:301},title:'PRIVATE TITLE',runtime:100};
 const badMovie={ids:{trakt:400},title:'UNMATCHED PRIVATE TITLE'};
 const oldProgress={'movie:tt100':{...entry,completed:true},'series:kitsu:48233:1':{...entry,completed:true}};
 const before={library,history:oldProgress};
 it('reports exact category counts, deduplicates targets, and distinguishes already present from actual imports',()=>{
   const snapshot:Snapshot={
     ...blank,watchCounts:{movies:3,shows:1},watch:[{movie},{movie:otherMovie},{movie:badMovie},{show}],
     movies:[{movie,last_watched_at:time,plays:3},{movie:otherMovie,last_watched_at:time,plays:2},{movie:otherMovie,last_watched_at:time,plays:2}],
     shows:[{show,seasons:[{number:1,episodes:[{number:13,last_watched_at:time,plays:1},{number:14,last_watched_at:time,plays:2},{number:15,last_watched_at:time,plays:0}]}]}],
     playback:[{movie:otherMovie,progress:50,paused_at:new Date(at+100).toISOString()}]
   };
   const plan=reconcile(snapshot,before.library,before.history,links,{});
   const after={library:[...library,...plan.imported],history:{...before.history,...plan.incoming}};
   const audit=auditTrakt(snapshot,before,after,links,plan,at);
   expect(audit.source).toMatchObject({watchMovies:3,watchShows:1,watchedMovies:2,watchedMovieRows:3,watchedShows:1,watchedEpisodes:2,episodeRows:3,playbackRows:1,moviePlays:5,episodePlays:3});
   expect(audit.watchlist).toMatchObject({rows:4,matched:3,added:2,existing:1});
   expect(audit.movies).toMatchObject({rows:3,matched:2,duplicates:1,existing:1,added:1});
   expect(audit.episodes).toMatchObject({rows:3,matched:2,existing:1,added:1});
   expect(audit.playback).toMatchObject({rows:1,matched:1,added:1});
   expect(audit.destination.confirmedSaved).toBe(2);expect(audit.destination.confirmedProgress).toBe(2);
   expect(audit.destination.representedWatchedShows).toBe(1);
   expect(audit.watchlistVerified).toBe(false);
   expect(audit.reasons).toMatchObject({'Missing or invalid IMDb ID':1,'Unplayed episode (ignored)':1});
   expect(JSON.stringify(audit)).not.toMatch(/PRIVATE TITLE|tt301|tt200|kitsu/);
 });
 it('does not report an intended saved title or bookmark as imported when it did not persist',()=>{
   const snapshot={...blank,watch:[{movie:otherMovie}],movies:[{movie:otherMovie,last_watched_at:time}]};
   const plan=reconcile(snapshot,[],{},[],{});
   const audit=auditTrakt(snapshot,{library:[],history:{}},{library:[],history:{}},[],plan,at);
   expect(audit.watchlist.notPresent).toBe(1);expect(audit.movies.notPresent).toBe(1);
   expect(audit.destination.confirmedSaved).toBe(0);expect(audit.destination.confirmedProgress).toBe(0);
   expect(audit.source.moviePlays).toBe(null);
 });
 it('reports unmatched IMDb/title, missing resume runtime, invalid positions and retains newer local state',()=>{
   const snapshot:Snapshot={...blank,watch:[{movie:badMovie},{show:{ids:{imdb:'tt999'},title:''}}],
     playback:[{show,episode:{season:1,number:8},progress:20,paused_at:time},{movie:otherMovie,progress:100,paused_at:time},{movie,progress:40,paused_at:time}]};
   const local={library:[],history:{'movie:tt100':{...entry,updatedAt:at+10}}};
   const plan=reconcile(snapshot,local.library,local.history,[],{});
   const audit=auditTrakt(snapshot,local,local,[],plan,at);
   expect(audit.watchlist.matched).toBe(0);expect(audit.playback).toMatchObject({rows:3,matched:2,existing:1,notPresent:1});
   expect(audit.reasons).toMatchObject({'Missing or invalid IMDb ID':1,'Missing title':1,'Position outside supported resume range':1,'Resume position missing a runtime':1});
 });
 it('marks aggregate playback counts unavailable when conflicting duplicate play counts occur',()=>{
   const snapshot={...blank,movies:[{movie,last_watched_at:time,plays:1},{movie,last_watched_at:time,plays:2}]};
   const plan=reconcile(snapshot,[],{},[],{});
   const audit=auditTrakt(snapshot,{library:[],history:{}},{library:[],history:plan.incoming},[],plan,at);
   expect(audit.source.moviePlays).toBeNull();
 });
});

it('does not acknowledge unconfirmed incoming records in the next sync checkpoint',()=>{
 const previous={watch:['movie:tt100'],sent:{old:at-100,unrelated:at-50}};
 const next={watch:['movie:tt100'],sent:{old:at,new:at,kept:at,unrelated:at-50,outgoing:at}};
 const actual={kept:entry};
 const result=verifiedTraktCheckpoint(next,previous,[['old',entry],['new',entry],['kept',entry]],actual);
 expect(result).toEqual({watch:['movie:tt100'],sent:{old:at-100,kept:at,unrelated:at-50,outgoing:at}});
 expect(next.sent.new).toBe(at);expect(previous.sent.old).toBe(at-100);
});

it('shows identified Trakt-only or unpersisted titles in a read-only category, never in the sync write plan',()=>{
 const noImdb={ids:{trakt:1234},title:'Visible Trakt title'},unidentifiable={ids:{},title:'Do not invent an ID'},noTitle={ids:{trakt:4321},title:''},knownButNoProgress={ids:{imdb:'tt777',trakt:777},title:'No resume runtime'};
 const snapshot:Snapshot={...blank,watch:[{movie:noImdb},{movie:unidentifiable},{movie:noTitle},{movie}],
   movies:[{movie:noImdb,last_watched_at:time}],shows:[{show:{ids:{trakt:22},title:'Unmapped show'},seasons:[{number:1,episodes:[{number:1,last_watched_at:time}]}]}],
   playback:[{movie:knownButNoProgress,progress:25,paused_at:time}]};
 const prior={watch:['movie:tt100']};
 const result=reconcile(snapshot,[],{},[],prior);
 const category=unmatchedTraktTitles(snapshot,{library:[],history:{}},[],prior);
 expect(category).toMatchObject({key:'coreUnmatched',kind:'unmatched',status:'verified',editable:false,rows:5,unmatched:4});
 expect(category.titles.map(t=>t.id).sort()).toEqual(['trakt:movie:1234','trakt:series:22','tt777']);
 expect(category.unresolved).toEqual(['No compatible IMDb or Trakt ID','Missing title or media identity']);
 expect(category.observations).toEqual([{type:'movie',id:'trakt:movie:1234',watchLater:true,watched:true},{type:'series',id:'trakt:series:22',watched:true},{type:'movie',id:'tt777',inProgress:true}]);
 expect(result.imported).toEqual([]);expect(result.incoming).toEqual({});expect(result.add).toEqual([]);expect(result.remove).toEqual([]);
});
it('omits a title from the fallback category once its watchlist or progress record is confirmed',()=>{
 const snapshot:Snapshot={...blank,watch:[{movie}],movies:[{movie,last_watched_at:time}]};
 const category=unmatchedTraktTitles(snapshot,{library,history:{'movie:tt100':{...entry,completed:true}}},[],{});
 expect(category.titles).toEqual([]);expect(category.rows).toBe(0);
});

it('does not duplicate a represented title just because one endpoint lacked an IMDb ID',()=>{
 const known={ids:{trakt:1234,imdb:'tt100'},title:'Known'},missing={ids:{trakt:1234},title:'Known'};
 const snapshot:Snapshot={...blank,watch:[{movie:known}],movies:[{movie:missing,last_watched_at:time}]};
 const cat=unmatchedTraktTitles(snapshot,{library,history:{}},[],{});
 expect(cat.rows).toBe(0);
});
