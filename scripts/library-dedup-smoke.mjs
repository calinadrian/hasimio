// Real renderer, isolated synthetic profile, no account, episode streams or network.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {preview} from 'vite';
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}}),origin=server.resolvedUrls.local[0];
let browser;
const pairs=[
 ['The Apothecary Diaries','2023','tt26743760','kitsu:47083'],
 ['Lord of Mysteries','2025','tt28618556','kitsu:48233'],
 ['SPY x FAMILY','2022','tt13706018','kitsu:45398'],
];
try{
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 page.setDefaultTimeout(7500);const errors=[];const streamRequests=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
   const url=route.request().url();
   if(url.includes('/stream/'))streamRequests.push(url);
   if(!url.startsWith(origin))return route.abort();
   if(url.startsWith(origin+'api/'))return route.fulfill({json:{metas:[],people:[],streams:[],channels:[]}});
   return route.continue();
 });
 await page.addInitScript(({pairs})=>{
   if(localStorage.getItem('dedup-fixture'))return;
   const now=Date.now(),titles=[],saved=[],history={};
   function series(id,name,releaseInfo,extra={}){
     return {id,type:'series',name,releaseInfo,description:'Synthetic test title',metadataFetchedAt:now,...extra};
   }
   for(const [name,year,imdb,kitsu] of pairs){
     const anime=series(kitsu,name,year,{category:'anime',animeFormat:'TV',seasonIds:[kitsu],episodeDatesVersion:2,videos:[1,2].map(n=>({id:kitsu+':'+n,episode:n,season:1,aired:true}))});
     const ids=imdb===pairs[0][2]?[1,2]:[1,2,59];
     const provider=series(imdb,name,year,{videos:ids.map(n=>({id:imdb+':1:'+n,episode:n,season:1,aired:true}))});
     saved.push(anime);titles.push(anime,provider);
     for(const v of anime.videos)history['series:'+v.id]={titleKey:'series:'+kitsu,videoId:v.id,completed:true,manual:true,position:1,duration:1,updatedAt:now-2};
     history['series:'+imdb+':1:59']={titleKey:'series:'+imdb,videoId:imdb+':1:59',episodeLabel:'S1 E59',completed:false,position:1060,duration:1440,updatedAt:now};
   }
   for(const [name,year,id] of [['Suits','2011–2019','tt1632701'],['Suits','2018','tt8084058'],['Berserk','1997','tt0318871'],['Berserk','2016','tt5847454']]){
     saved.push(series(id,name,year));
   }
   localStorage.setItem('hasimio:library',JSON.stringify(saved));
   localStorage.setItem('hasimio:progress-metadata:v1',JSON.stringify(titles));
   localStorage.setItem('hasimio:playback-progress:v1',JSON.stringify(history));
   localStorage.setItem('dedup-fixture','1');
 },{pairs});
 await page.goto(origin);await page.getByRole('button',{name:'Library',exact:true}).click();
 await page.locator('.library-header .count-label').filter({hasText:'7 titles'}).waitFor();
 const initial=await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:playback-progress:v1')));
 const cards=page.locator('.library-workspace .poster-card');
 const field=page.getByLabel('Search your library');
 for(const [name] of pairs){
   await field.fill(name);await cards.first().waitFor();
   await page.waitForFunction(()=>document.querySelectorAll('.library-workspace .poster-card').length===1);
   const attrs=await cards.first().getAttribute('aria-label');assert.match(attrs,/Anime/);assert.match(attrs,/Resume.*E59/);
 }
 for(const name of ['Suits','Berserk']){
   await field.fill(name);await page.waitForFunction(()=>document.querySelectorAll('.library-workspace .poster-card').length===2);
 }
 await field.fill('The Apothecary Diaries');await cards.first().click();
 const detail=page.locator('.detail-dialog[open]');await detail.getByText('Resume point S1 E59 is saved',{exact:false}).waitFor();
 assert.equal(await detail.locator('.episode-select[aria-current=true]').count(),0);
 assert.equal(await detail.locator('video').count(),0);
 assert.equal(streamRequests.some(u=>u.includes('tt26743760:1:1')),false,'Missing exact resume must not open E1');
 await detail.locator('.close-dialog').click();
 await page.getByRole('button',{name:/Actions for The Apothecary Diaries/}).click();
 await page.getByRole('menuitemcheckbox',{name:'Remove from Watch later'}).click();
 const membership=await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:library')).map(v=>v.id));
 assert(!membership.includes('kitsu:47083'));assert(!membership.includes('tt26743760'));assert.equal(membership.length,6);
 await cards.first().waitFor(); // Viewing history still keeps the card present.
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:playback-progress:v1'))),initial);
 assert.deepEqual(errors,[]);
 console.log('PASS: 3 duplicate families unified, remakes retained, actual E59 resume, no auto episode replacement, original saved membership action and immutable watch history.');
}finally{await browser?.close();await new Promise(r=>server.httpServer.close(r));}
