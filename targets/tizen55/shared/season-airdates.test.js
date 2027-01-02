import {describe,expect,it,vi} from 'vitest';
import {fillSeasonAirDates} from './season-airdates.mjs';

const origin='https://api.tvmaze.com';
const show={id:24,type:'Animation',name:'Sample',premiered:'2020-04-04'};
const record=(over={})=>({id:'s3',attributes:{startDate:'2024-10-04',endDate:'2024-10-25',status:'finished',subtype:'TV',...over}});
const videos=[1,2,3].map(episode=>({id:'kitsu:30:'+episode,season:1,episode}));
const rows=[
 {season:1,number:1,airdate:'2020-04-04'},
 {season:3,number:1,airdate:'2024-10-04'},{season:3,number:2,airdate:'2024-10-18'},
 {season:3,number:3,airdate:'2024-10-25'},{season:3,number:4,airdate:'2025-03-01'},
];
async function run({list=videos,records=[record()],found=[{show}],dates=rows,fail=false,signal}={}){
 const loaded=new Map(records.map(r=>[r.id,list]));
 const fetch=vi.fn(async(url,init)=>{
   expect(url.origin).toBe(origin); expect(init.credentials).toBe('omit');expect(init.redirect).toBe('error');
   if(fail) throw new Error('offline');
   return new Response(JSON.stringify(url.pathname==='/search/shows'?found:dates));
 });
 await fillSeasonAirDates('Sample','2020-04-04',records,loaded,fetch,signal);
 return {list:loaded.get('s3'),fetch};
}
describe('published episode dates for Kitsu seasons',()=>{
 it('uses the specific season premiere, preserves IDs and existing dates, and respects a skipped week',async()=>{
   const list=videos.map((v,i)=>i===1?{...v,released:'2024-10-18'}:v);
   const result=await run({list});
   expect(result.list.map(x=>[x.id,x.released,x.releaseSource])).toEqual([
    ['kitsu:30:1','2024-10-04','tvmaze'],['kitsu:30:2','2024-10-18',undefined],['kitsu:30:3','2024-10-25','tvmaze']]);
   expect(result.fetch).toHaveBeenCalledTimes(2);
 });
 it('maps a split cour only by its dated first local episode, not its synthetic season ordinal',async()=>{
   const result=await run({dates:rows.map(e=>e.season===3?{...e,number:e.number+12}:e)});
   expect(result.list[2].released).toBe('2024-10-25');
 });
 it('does not invent a date when there is no corresponding published row',async()=>{
   const result=await run({dates:rows.filter(e=>!(e.season===3&&e.number===2))});
   expect(result.list[1].released).toBeUndefined();expect(result.list[2].released).toBe('2024-10-25');
 });
 it('leaves other titles, remakes, ambiguous matches and mismatched episode orders alone',async()=>{
   for (const options of [{found:[{show:{...show,name:'A Sample'}}]},{found:[{show:{...show,premiered:'2008-05-04'}}]},{found:[{show},{show:{...show,id:3}}]},{dates:rows.map(e=>({...e,airdate:'2020-04-01'}))},{list:videos.map((v,i)=>i===1?{...v,released:'2024-10-19'}:v)},{dates:[...rows,rows[2]]}]){
    const result=await run(options);expect(result.list.every(v=>!v.releaseSource)).toBe(true);
   }
 });
 it('never promotes an unreleased season or a known future episode',async()=>{
   const unreleased=await run({records:[record({status:'unreleased'})]});
   expect(unreleased.fetch).not.toHaveBeenCalled();
   const future=await run({list:videos.map((v,i)=>i===2?{...v,released:'2099-01-01'}:v)});
   expect(future.list[2].released).toBe('2099-01-01');
 });
 it('fails open without modifying Kitsu on metadata outage',async()=>{
   const out=await run({fail:true});expect(out.list).toEqual(videos);
 });
});


it('fills missing episode titles and stills only from the corroborated row and keeps Kitsu assets',async()=>{
 const enriched=rows.map(e=>({...e,name:'Published title '+e.number,image:{medium:'https://static.tvmaze.com/episode/'+e.number+'.jpg'}}));
 const list=videos.map((v,i)=>({...v,released:rows[i+1].airdate,...(i===0?{title:'Kitsu title',thumbnail:'https://media.kitsu.io/still.jpg'}:{})}));
 const result=await run({list,dates:enriched});
 expect(result.list[0]).toEqual(list[0]);
 expect(result.list[1]).toMatchObject({title:'Published title 2',thumbnail:'https://static.tvmaze.com/episode/2.jpg',episodeDetailsSource:'tvmaze'});
 expect(result.list[1].releaseSource).toBeUndefined();
 expect(result.list[2].id).toBe('kitsu:30:3');
});
it('does not trust an ambiguous alignment, an insecure or off-provider still, or invent an unavailable photo',async()=>{
 const dated=rows.map(e=>({...e,name:'Published title',image:{original:'http://static.tvmaze.com/unsafe.jpg',medium:'https://wrong.example/unrelated.jpg'}}));
 const result=await run({dates:dated});
 expect(result.list.every(v=>!v.thumbnail)).toBe(true);
 expect(result.list.every(v=>v.title==='Published title')).toBe(true);
 const mismatch=await run({list:videos.map((v,i)=>i===1?{...v,released:'2024-10-19'}:v),dates:dated});
 expect(mismatch.list.every(v=>!v.thumbnail&&!v.title)).toBe(true);
});
it('never fills a still for future episodes; preserves valid date/title/thumbnail data without refetching',async()=>{
 const future=record({startDate:'2099-10-04',endDate:'2099-10-25',status:'current'});
 const schedule=rows.map(e=>e.season===3?{...e,airdate:e.airdate.replace('2024','2099'),image:{original:'https://static.tvmaze.com/sample.jpg'}}:e);
 const result=await run({records:[future],dates:schedule});
 expect(result.list[0].released).toBe('2099-10-04');
 expect(result.list.every(v=>!v.thumbnail)).toBe(true);
 const complete=await run({list:videos.map((v,i)=>({...v,released:rows[i+1].airdate,title:'Kitsu title',thumbnail:'https://media.kitsu.io/existing.jpg'}))});
 expect(complete.fetch).not.toHaveBeenCalled();
});

