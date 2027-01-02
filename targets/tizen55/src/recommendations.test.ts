import {describe,expect,it} from 'vitest';
import {freshPicks,recentlyWatched,similarSource} from './recommendations';
import {titles} from './catalogs';

describe('recommendations',()=>{
  it('uses an enabled source with a similar catalog for its ID prefix',()=>{
    expect(similarSource([titles],{type:'movie',id:'tt1'})).toBe(titles);
    expect(similarSource([titles],{type:'anime',id:'kitsu:1'})).toBeUndefined();
    expect(similarSource([{...titles,enabled:false}],{type:'movie',id:'tt1'})).toBeUndefined();
  });
  it('lists recently played titles once each, newest first',()=>{
    const a={id:'tt1',type:'movie',name:'A'},b={id:'tt2',type:'series',name:'B'};
    const history={'movie:tt1':{position:1,duration:9,updatedAt:1,completed:false},'series:tt2:1:1':{position:1,duration:9,updatedAt:3,completed:false,titleKey:'series:tt2'},'series:tt2:1:2':{position:1,duration:9,updatedAt:2,completed:false,titleKey:'series:tt2'}};
    expect(recentlyWatched(history,[a,b],5).map(m=>m.id)).toEqual(['tt2','tt1']);
  });
  it('skips finished and already shown titles',()=>{
    const items=['tt1','tt2','tt3'].map(id=>({id,type:'movie',name:id}));
    const exclude=new Set(['movie:tt3']);
    expect(freshPicks(items,{'movie:tt1':{position:9,duration:9,updatedAt:1,completed:true}},exclude).map(m=>m.id)).toEqual(['tt2']);
    expect(exclude.has('movie:tt2')).toBe(true);
  });
});
