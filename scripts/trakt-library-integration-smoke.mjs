// The actual renderer, profile storage and native Trakt request/response planner.
// An isolated Playwright context and temporary mock account make network and
// remote writes fully observable without touching anyone's real account.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createTrakt} from '../electron/trakt.mjs';
const dir=await mkdtemp(join(tmpdir(),'trakt-library-fixture-'));
const time='2026-01-01T10:00:00Z';
const item=(id,title,imdb=true)=>({title,ids:{trakt:id,...(imdb?{imdb:'tt'+id}:{})},runtime:100});
const watched=item(911101,'Watched film'),other=item(911102,'Second watched film'),saved=item(911103,'Watch later film'),paused=item(911104,'Paused film');
const show=item(911105,'Started show'),unmatched=item(911106,'Unmatched watched film',false),collected=item(911107,'Collected film',false);
let now=Date.now(),listMembers=[{type:'movie',movie:other}],badCollection=false;
const calls=[];
const rawWatched=[{movie:watched,last_watched_at:time,plays:3},{movie:other,last_watched_at:time,plays:2},{movie:unmatched,last_watched_at:time,plays:1}];
const rawShows=[{show,seasons:[{number:1,episodes:[{number:1,plays:2,last_watched_at:time}]}]}];
const rawPlayback=[{movie:paused,type:'movie',progress:20,paused_at:time}];
const rawWatch=[{movie:watched,type:'movie'},{movie:saved,type:'movie'}];
const response=(rows,q,paged=true)=>{
 const page=Number(q.get('page')??1),limit=2,last=Math.max(1,Math.ceil(rows.length/limit));
 const chosen=paged&&q.has('page')?rows.slice((page-1)*limit,page*limit):rows;
 const headers=paged&&q.has('page')?{'X-Pagination-Page':String(page),'X-Pagination-Limit':String(limit),'X-Pagination-Page-Count':String(last),'X-Pagination-Item-Count':String(rows.length)}:{};
 return Response.json(chosen,{headers});
};
const request=async(url,opt)=>{
 const u=new URL(url),q=u.searchParams,path=u.pathname;
 if(u.hostname==='auth.trakt.tv'){
   if(path.endsWith('/device/code'))return Response.json({device_code:'fixture-device',user_code:'TEST',verification_url:'https://auth.trakt.tv/activate',interval:5,expires_in:900});
   if(path.endsWith('/device/token'))return Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_in:600});
   throw Error('Unexpected auth operation');
 }
 assert.equal(u.hostname,'api.trakt.tv');
 assert.equal(opt.headers.Authorization,'Bearer fixture-access');calls.push({path,method:opt.method,query:Object.fromEntries(q),body:opt.body});
 switch(path){
   case '/sync/last_activities':return Response.json({movies:{watched_at:time},episodes:{watched_at:time}});
   case '/sync/watched/movies':return response(rawWatched,q);
   case '/sync/watched/shows':assert.equal(q.get('extended'),'progress');return response(rawShows,q);
   case '/sync/watchlist/movies/rank/asc':return response(rawWatch,q);
   case '/sync/watchlist/shows/rank/asc':
   case '/sync/watchlist/seasons/rank/asc':
   case '/sync/watchlist/episodes/rank/asc':
   case '/sync/collection/episodes':
   case '/users/me/lists/collaborations':
   case '/users/likes/lists':return response([],q);
   case '/sync/playback':return response(rawPlayback,q,false);
   case '/sync/collection/movies':return badCollection?Response.json({}, {status:403}):response([{movie:collected}],q);
   case '/users/me/lists':return response([{name:'Fixture list',ids:{trakt:31},item_count:listMembers.length}],q);
   case '/users/me/lists/31/items/movie,show,season,episode/rank/asc':
   case '/users/me/lists/31/items':return response(listMembers,q);
   case '/movies/tt911102':return Response.json(other);
   case '/users/me/lists/31/items/remove':{
     assert.equal(opt.method,'POST');assert.deepEqual(JSON.parse(opt.body),{movies:[{ids:{trakt:911102}}]});
     listMembers=[];return Response.json({deleted:{movies:1},not_found:{movies:[],shows:[],seasons:[],episodes:[]}});
   }
   default:throw Error('Unexpected synthetic API request: '+path);
 }
};
const native=createTrakt({dir,now:()=>now++,safeStorage:{isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'mock',encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>Buffer.from(b).reverse().toString()},request});
let server,browser;
try{
 await native('default','connect',{id:'a'.repeat(64),redirect:'https://example.test/'});now+=6000;assert.equal(await native('default','poll'),true);
 server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}});
 const origin=server.resolvedUrls.local[0];browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(7500);
 await page.route('**/*',route=>{
   const url=route.request().url();
   if(!url.startsWith(origin))return route.abort();
   if(url.startsWith(origin+'api/'))return route.fulfill({json:{metas:[],people:[],streams:[],channels:[]}});
   return route.continue();
 });
 await page.exposeFunction('traktFixtureBridge',native);
 await page.addInitScript(({show})=>{
   // Only the series metadata, not the watch or collection contents, is seeded.
   if(!localStorage.getItem('fixture-ready')){
     localStorage.setItem('hasimio:progress-metadata:v1',JSON.stringify([{id:show.ids.imdb,type:'series',name:show.title,metadataFetchedAt:Date.now(),description:'Fixture only',videos:[1,2].map(n=>({id:show.ids.imdb+':1:'+n,episode:n,season:1}))}]));
     localStorage.setItem('fixture-ready','1');
   }
   window.hasimioDesktop={getUpdate:async()=>({current:'1.0.8',status:'preview'}),onUpdate:()=>()=>{},trakt:(...args)=>window.traktFixtureBridge(...args)};
 },{show});
 await page.goto(origin);
 await page.getByRole('button',{name:'Library',exact:true}).click();
 await page.locator('.library-header .count-label').filter({hasText:'7 titles'}).waitFor();
 const content=()=>page.locator('.library-workspace');
 const filter=name=>page.getByRole('group',{name:'Watch status'}).getByRole('button',{name:new RegExp('^'+name)});
 const shown=async count=>{await page.getByRole('navigation',{name:'titles pages'}).getByRole('status').filter({hasText:'of '+count+' titles'}).waitFor();};
 await filter('Watched history').click();await shown(4);
 await content().getByRole('group',{name:'Unmatched watched film, Trakt only, no catalog match, Watched'}).waitFor();
 await filter('Finished').click();await shown(3);
 await filter('In progress').click();await shown(2);
 await filter('Watch later').click();await shown(2);
 await filter('All titles').click();await shown(7);
 await page.getByRole('button',{name:'Filters and display',exact:true}).click();
 const source=page.getByLabel('Library source',{exact:true});await source.selectOption('collection');
 await content().getByRole('group',{name:'Collected film, Trakt only, no catalog match'}).waitFor();
 await source.selectOption('list:31');await content().getByRole('button',{name:/Second watched film/}).first().waitFor();
 assert.equal(await content().locator('.poster-card').count(),1);
 await source.selectOption('');await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:library')).length),2);
 assert.equal(calls.filter(c=>c.method==='POST').length,0);
 assert(calls.some(c=>c.path==='/sync/watched/movies'&&c.query.page==='2'),'history must traverse every page');
 await page.locator('.profile-menu-button').click();await page.getByRole('menuitem',{name:'Settings'}).click();await page.getByRole('button',{name:'Trakt',exact:true}).click();
 const audit=page.getByLabel('Trakt sync report',{exact:true});await audit.getByText('Trakt aggregate plays',{exact:false}).waitFor();assert.match(await audit.innerText(),/movies 6/);
 await page.getByRole('button',{name:'Sync now',exact:true}).waitFor();await page.waitForFunction(()=>![...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Sync now').disabled);
 const cat=page.getByLabel('Trakt collection and lists',{exact:true});
 await cat.getByText('Edit a membership on Trakt',{exact:true}).click();
 await cat.getByLabel('Destination',{exact:true}).selectOption('list:31');await cat.getByLabel('Find a library title',{exact:true}).fill(other.title);
 await cat.getByLabel('Title',{exact:true}).selectOption('movie|'+other.ids.imdb);
 await cat.getByRole('button',{name:'Remove this membership from Trakt',exact:true}).click();
 await cat.getByText('Change confirmed by Trakt.',{exact:false}).waitFor();
 assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.path),['/users/me/lists/31/items/remove']);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:library')).length),2);
 badCollection=true;
 await page.getByRole('button',{name:'Sync now',exact:true}).click();
 await page.getByLabel('Trakt category check',{exact:true}).getByText(/1 stale retained/).waitFor();
 // Collection survives a failed refresh, with a stale marker, but is not
 // reported as a successful current import. Other categories are retained.
 await page.getByRole('button',{name:'Library',exact:true}).click();
 await page.locator('.library-header .count-label').filter({hasText:'7 titles'}).waitFor();
 await filter('All titles').click();await page.getByRole('button',{name:'Filters and display',exact:true}).click();
 const collectionOption=source.locator('option[value=collection]'); assert.match(await collectionOption.innerText(),/last synced/);
 await source.selectOption('collection');await content().getByRole('group',{name:'Collected film, Trakt only, no catalog match'}).waitFor();
 assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.deepEqual(errors,[]);
 console.log('PASS actual createTrakt → renderer: all paginated history, unmatched and collection/list, counts, explicit single remote list edit, verified readback, stale preserved, no implicit writes.');
}finally{
 await browser?.close();if(server)await new Promise(r=>server.httpServer.close(r));await rm(dir,{recursive:true,force:true});
}
