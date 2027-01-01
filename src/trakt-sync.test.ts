import {describe,it,expect} from 'vitest';
import {reconcile,identify,historyPayload,listPayload,type Snapshot} from './trakt-sync';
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
