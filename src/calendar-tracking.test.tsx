import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import TrackedCalendar from './TrackedCalendar';
import {calendarSeeds,calendarQueue,calendarSchedule,scanCalendar,titleKey,type CalendarCache} from './calendar-tracking';
import {calendarIndex} from './calendar-index';
import {projectLibrary} from './library-view';
import {demoAddon,type Meta} from './media';

const addon={...demoAddon,builtin:false,manifest:{...demoAddon.manifest,id:'fixture',types:['movie','series','anime'],idPrefixes:['tt','kitsu:']}};
const show=(n:number):Meta=>({id:'tt'+n,name:'Fixture '+n,type:'series'});
const history=(n:number,done=true)=>({titleKey:'series:tt'+n,videoId:'tt'+n+':1:1',completed:done,position:1,duration:3,updatedAt:7});
const scheduled=(m:Meta)=>({...m,metadataFetchedAt:Date.now(),videos:[{id:m.id+':1:2',title:'Next',season:1,episode:2,released:'2099-01-03'}]});
const noop=()=>{};
describe('the full-library calendar',()=>{
  it('uses the same tracked membership as All Titles, not just Watch later, and never modifies a source list',()=>{
    const [saved,watched,watching,collection,personal,other]=[1,2,3,4,5,6].map(n=>scheduled(show(n)));
    const categories=[{key:'coll',kind:'collection' as const,name:'Collection',status:'verified' as const,titles:[collection,saved],unmatched:0},
      {key:'list:1',kind:'list' as const,name:'Mine',status:'verified' as const,titles:[personal,collection],unmatched:0}];
    const records={'series:tt2:1:1':history(2),'series:tt3:1:1':history(3,false)},savedTitles=[saved];
    const before=JSON.stringify([records,savedTitles,categories]);const items=projectLibrary(savedTitles,records,[watched,watching,other],[],categories);
    const seeds=calendarSeeds(items);
    expect(seeds.map(m=>m.id).sort()).toEqual(['tt1','tt2','tt3','tt4','tt5']);
    expect(seeds.slice(0,2).map(m=>m.id).sort()).toEqual(['tt2','tt3']);
    const markup=renderToStaticMarkup(<TrackedCalendar items={items} addons={[addon]} tick={0} onOpen={noop} onDiscover={noop}/>);
    expect(markup).toContain('5 tracked');expect(markup).toContain('5 with upcoming dates');
    expect(JSON.stringify([records,savedTitles,categories])).toBe(before);
  });
  it('uses the calendar provider, never the active episode namespace, when a known alias was grouped',()=>{
    const resume={...show(1),id:'kitsu:42'},dates=scheduled(show(2));
    expect(calendarSeeds([{meta:resume,calendarMeta:dates,watching:true,saved:true}])).toEqual([dates]);
  });
  it('checks every eligible title in a large library without guesses, a date-window cap or duplicate episodes',async()=>{
    const all=Array.from({length:1200},(_,i)=>show(i)),cache:CalendarCache=new Map();let active=0,peak=0,calls=0;
    const queue=calendarQueue([...all,{...show(1),id:'trakt:series:999'}],cache,[addon]);
    expect(queue).toHaveLength(1200);
    const result=await scanCalendar(queue,cache,[addon],new AbortController().signal,noop,{delay:0,load:async m=>{
      active++;peak=Math.max(active,peak);calls++;await Promise.resolve();active--;
      const v=scheduled(m).videos[0];return {...m,metadataFetchedAt:100,videos:[v,{...v,id:m.id+':alias'},{id:'missing',released:'2099'},{id:'invalid',released:'2099-02-31'}]};
    }});
    expect(result).toBe('ready');expect(calls).toBe(1200);expect(peak).toBe(2);
    expect(calendarQueue(all,cache,[addon],0,101)).toHaveLength(0);
    const view=calendarIndex([...cache.values()],new Date(2099,0,1),Date.now());
    expect(view.events).toHaveLength(1200);expect(view.tracked.filter(x=>x.next)).toHaveLength(1200);
    expect(calendarIndex([...cache.values()],new Date(2099,1,1),Date.now()).events).toEqual([]);
  });
  it('backs off without truncating later titles after provider errors; known dates survive',async()=>{
    const seeds=Array.from({length:30},(_,i)=>scheduled(show(i))),cache=new Map<string,Meta>();let count=0;const backoffs:boolean[]=[];
    const r=await scanCalendar(seeds,cache,[addon],new AbortController().signal,noop,{delay:0,failureDelay:0,onBackoff:v=>backoffs.push(v),load:async m=>{if(++count<=6)throw Error('offline');return scheduled(m);}});
    expect(r).toBe('ready');expect(count).toBe(30);expect(backoffs).toEqual([true,false]);expect(cache.get(titleKey(seeds[29]))?.metadataError).toBeUndefined();expect(cache.get(titleKey(seeds[0]))?.videos?.[0].released).toBe('2099-01-03');
  });
  it('cancels without committing late replies and retries partial schedules only once',async()=>{
    const cache=new Map<string,Meta>(),ctl=new AbortController(),s=show(7);
    await scanCalendar([s],cache,[addon],ctl.signal,noop,{delay:0,load:async m=>{ctl.abort();return scheduled(m);}});
    expect(cache.size).toBe(0);
    let tries=0;await scanCalendar([s],cache,[addon],new AbortController().signal,noop,{delay:0,partialDelay:0,load:async m=>{tries++;return {...scheduled(m),metadataPartial:true};}});
    expect(tries).toBe(2);expect(cache.get(titleKey(s))?.metadataPartial).toBe(true);
  });
  it('preserves date-only releases today without bringing back already-aired timed episodes, and keeps films apart',()=>{
    const now=new Date(2027,0,2,15).getTime(),meta=calendarSchedule({...show(88),videos:[{id:'early',released:'2027-01-02T09:00:00'},{id:'today',released:'2027-01-02'}]});
    const {events,tracked}=calendarIndex([meta,{id:meta.id,name:meta.name,type:'movie',released:'2027-01-03'}],new Date(now),now);
    expect(events).toHaveLength(3);expect(tracked.map(i=>i.next?.id)).toEqual(['today',meta.id]);
  });
});
