import {it,expect,afterEach} from 'vitest';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTrakt} from './trakt.mjs';
const dirs=[];
afterEach(()=>{for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'trakt-test-'));dirs.push(dir);
 const safeStorage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()};
 const queue=[],calls=[],activities=[],activityCalls=[];
 let now=0;
 const request=async(url,options)=>{
   if(url.endsWith('/sync/last_activities')){
     activityCalls.push({url,...options});
     return Response.json(activities.shift()??{movies:{watched_at:'2026-01-01'}});
   }
   calls.push({url,...options});
   const row=queue.shift();
   if(!row)throw Error('Missing fixture for '+new URL(url).pathname);
   const [body,status=200,pages=url.includes('/sync/playback?extended=full')&&!url.includes('page=')?null:1]=row;
   const headers=typeof pages==='object'?pages??{}:{'X-Pagination-Page-Count':String(pages)};
   return status===204?new Response(null,{status,headers}):Response.json(body,{status,headers});
 };
 return {dir,queue,calls,activities,activityCalls,tick:ms=>now+=ms,send:createTrakt({request,safeStorage,dir,now:()=>now})};
}
const config={id:'a'.repeat(64),redirect:'https://example.org'};
const codes={device_code:'device',user_code:'TEST',verification_url:'https://auth.trakt.tv/activate',interval:5,expires_in:900};
const tokens={access_token:'fake-access',refresh_token:'fake-refresh',expires_in:600};
it('keeps device credentials private, polls on schedule, rotates refresh tokens and disconnects',async()=>{
 const {send,tick,calls,queue,dir}=fixture();
 queue.push([codes],[{},400],[tokens]);
 const login=await send('default','connect',config);
 expect(login).toEqual({url:codes.verification_url,code:'TEST',interval:5000});
 expect(await send('default','poll')).toBe(false);expect(calls).toHaveLength(1);
 tick(5000);expect(await send('default','poll')).toBe(false);
 tick(5000);expect(await send('default','poll')).toBe(true);
 expect(await send('default','status')).toBe(true);expect(await send('b'.repeat(32),'status')).toBe(false);
 expect(readFileSync(join(dir,'trakt-default.bin')).toString()).not.toContain('fake-access');
 tick(510000);queue.push([{...tokens,access_token:'new',refresh_token:'next'}],[[]],[[]],[[1],200,2],[[2],200,2],[[]],[[]]);
 const snapshot=await send('default','pull');
 expect(snapshot.watch).toEqual([1,2]);expect(snapshot.watchCounts).toEqual({movies:2,shows:0});
 expect(JSON.parse(calls[3].body).refresh_token).toBe('fake-refresh');
 expect(calls[4].headers.Authorization).toBe('Bearer new');
 expect(calls[6].url).toContain('/sync/watchlist/movies/');
 expect(calls[7].url).toContain('page=2');
 expect(calls.every(c=>c.redirect==='error')).toBe(true);
 queue.push([{ids:{trakt:123}}],[{}]);
 await send('default','pause',{id:'tt123',season:1,episode:2,progress:35});
 expect(JSON.parse(calls.at(-1).body)).toEqual({episode:{ids:{trakt:123}},progress:35});
 await send('default','disconnect');expect(await send('default','status')).toBe(false);
});
it('rejects invalid profiles, unexpected verification links and expired device codes',async()=>{
 const {send,tick,queue}=fixture();
 expect(()=>send('../','status')).toThrow();
 queue.push([{...codes,verification_url:'https://example.org'}],[codes]);
 await expect(send('default','connect',config)).rejects.toThrow('Invalid');
 await send('default','connect',config);tick(901000);
 await expect(send('default','poll')).rejects.toThrow('expired');
});

async function connectedFixture(){
 const f=fixture();f.queue.push([codes],[tokens]);
 await f.send('default','connect',config);f.tick(5000);await f.send('default','poll');
 f.calls.length=0;return f;
}
it('loads every watched page, explicitly requesting episode and special progress',async()=>{
 const {queue,calls,send}=await connectedFixture();
 const film=id=>({movie:{title:'Film '+id,ids:{imdb:'tt'+id}},last_watched_at:'2026-01-01T00:00:00Z'});
 const series=id=>({show:{title:'Show '+id,ids:{imdb:'tt'+id}},
  seasons:[{number:0,episodes:[{number:1,plays:1,last_watched_at:'2026-01-01T00:00:00Z'}]}]});
 // Short pages deliberately simulate a lower effective server limit.
 queue.push([[film(1)],200,2],[[film(2)],200,2],[[series(3)],200,2],[[series(4)],200,2],[[]],[[]],[[]]);
 const snapshot=await send('default','pull');
 expect(snapshot.movies.map(x=>x.movie.ids.imdb)).toEqual(['tt1','tt2']);
 expect(snapshot.shows.map(x=>x.show.ids.imdb)).toEqual(['tt3','tt4']);
 const urls=calls.map(c=>new URL(c.url));
 expect(urls.slice(0,4).map(u=>u.searchParams.get('page'))).toEqual(['1','2','1','2']);
 expect(urls.slice(0,4).every(u=>u.searchParams.get('limit')==='100')).toBe(true);
 expect(urls.slice(2,4).every(u=>u.pathname==='/sync/watched/shows'&&u.searchParams.get('extended')==='progress'&&u.searchParams.get('specials')==='true')).toBe(true);
 expect(calls.every(c=>c.method==='GET')).toBe(true);
});
it('continues reading headerless watched results to an empty page',async()=>{
 const {queue,calls,send}=await connectedFixture();
 queue.push([[{id:1}],200,null],[[{id:2}],200,null],[[],200,null],[[],200,null],[[]],[[]],[[]]);
 const snapshot=await send('default','pull');
 expect(snapshot.movies).toEqual([{id:1},{id:2}]);expect(calls).toHaveLength(7);
});
it.each([
 ['missing page',[[[{id:1}],200,2],[[],200,2]]],
 ['invalid total',[[[],200,'foo']]],
 ['changing total',[[[{id:1}],200,2],[[{id:2}],200,1]]],
 ['repeated page',[[[{id:1}],200,null],[[{id:1}],200,null]]],
 ['invalid response',[[{},200,1]]],
])('fails a %s before returning a partial snapshot',async(_,responses)=>{
 const {queue,calls,send}=await connectedFixture();queue.push(...responses,...responses);
 await expect(send('default','pull')).rejects.toThrow('incomplete pagination');
 expect(calls.every(c=>c.method==='GET')).toBe(true);
});

it('accepts a legacy single-page playback response with no pagination headers',async()=>{
 const {queue,send,calls}=await connectedFixture();
 queue.push([[]],[[]],[[]],[[]],[[{progress:20}],200,null]);
 expect((await send('default','pull')).playback).toEqual([{progress:20}]);
 expect(calls.filter(c=>c.url.includes('/sync/playback'))).toHaveLength(1);
 expect(new URL(calls.at(-1).url).searchParams.has('page')).toBe(false);
 expect(new URL(calls.at(-1).url).searchParams.has('limit')).toBe(false);
});
it.each([
 ['truncated count',[[[{id:1}],200,{'X-Pagination-Page-Count':'1','X-Pagination-Item-Count':'2'}]]],
 ['retroactive zero pages',[[[{id:1}],200,null],[[],200,0]]],
 ['wrong page number',[[[{id:1}],200,{'X-Pagination-Page':'3'}]]],
 ['impossible effective limit',[[[{id:1},{id:2}],200,{'X-Pagination-Limit':'1'}]]],
])('rejects %s without applying a partial history',async(_,responses)=>{
 const {queue,send}=await connectedFixture();queue.push(...responses,...responses);
 await expect(send('default','pull')).rejects.toThrow('incomplete pagination');
});

it('accepts explicit 204/zero collection and unpaginated empty playback without mistaking arbitrary null for empty',async()=>{
 const {queue,send}=await connectedFixture();
 queue.push([null,204,{'X-Pagination-Item-Count':'0','X-Pagination-Page-Count':'0'}],[[]],[[]],[[]],[null,204,null]);
 expect(await send('default','pull')).toEqual({movies:[],shows:[],watch:[],playback:[],watchCounts:{movies:0,shows:0}});
});
it('does not trust an ambiguous 204 watched response with no declared item count',async()=>{
 const {queue,send}=await connectedFixture();
 queue.push([null,204,null]);
 await expect(send('default','pull')).rejects.toThrow('expected array');
});
it('restarts from page one when the watched total shifts; returns only the renewed snapshot',async()=>{
 const {queue,calls,send}=await connectedFixture();
 queue.push([[{id:1}],200,2],[[{id:2}],200,1],[[{id:3}],200,2],[[{id:4}],200,2],[[]],[[]],[[]],[[]]);
 const r=await send('default','pull');
 expect(r.movies.map(x=>x.id)).toEqual([3,4]);
 expect(calls.slice(0,4).map(c=>new URL(c.url).searchParams.get('page'))).toEqual(['1','2','1','2']);
});
it('restarts from scratch when relevant activities changed during pull',async()=>{
 const {queue,activities,activityCalls,send}=await connectedFixture();
 activities.push({movies:{watched_at:'1'}},{movies:{watched_at:'2'}},{movies:{watched_at:'2'}},{movies:{watched_at:'2'}});
 queue.push([[{id:1}]],[[]],[[]],[[]],[[]],[[{id:2}]],[[]],[[]],[[]],[[]]);
 expect((await send('default','pull')).movies).toEqual([{id:2}]);
 expect(activityCalls).toHaveLength(4);
});
it('reports persistent mismatch with sanitized details and never writes',async()=>{
 const {queue,calls,send}=await connectedFixture();
 const fixtures=[[{private:'never log this'}],200,{'X-Pagination-Page-Count':'1','X-Pagination-Item-Count':'2'}];
 queue.push(fixtures,fixtures);
 const error=await send('default','pull').catch(e=>e);
 expect(error.message).toMatch(/\/sync\/watched\/movies, page=1: item total mismatch; HTTP 200, rows=1/);
 expect(error.message).not.toContain('never log this');
 expect(error.message).not.toContain('fake-access');
 expect(calls.every(c=>c.method==='GET')).toBe(true);
});
it('handles unexpectedly paginated playback by following all pages explicitly',async()=>{
 const {queue,calls,send}=await connectedFixture();
 queue.push([[]],[[]],[[]],[[]],[[{id:1}],200,2],[[{id:1}],200,2],[[{id:2}],200,2]);
 expect((await send('default','pull')).playback).toEqual([{id:1},{id:2}]);
 expect(calls.filter(c=>c.url.includes('/sync/playback')).map(c=>new URL(c.url).searchParams.get('page'))).toEqual([null,'1','2']);
});

it('honors Retry-After across subsequent core and category pulls without further API traffic',async()=>{
 const {queue,calls,tick,send,activityCalls}=await connectedFixture();
 queue.push([{},429,{'Retry-After':'60'}]);
 await expect(send('default','pull')).rejects.toThrow('rate limit');
 const count=calls.length,activityCount=activityCalls.length;
 await expect(send('default','pull')).rejects.toThrow('rate limit');
 // The category bridge handles per-category failures without writes/requests.
 const category=await send('default','pullCategories');
 expect(category.categories.every(c=>c.status==='unavailable')).toBe(true);
 expect(calls.length).toBe(count);expect(activityCalls.length).toBe(activityCount);
 tick(60000);queue.push([[]],[[]],[[]],[[]],[[]]);
 await expect(send('default','pull')).resolves.toMatchObject({movies:[],shows:[]});
});
