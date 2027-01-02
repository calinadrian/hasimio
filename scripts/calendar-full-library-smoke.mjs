// Run after npm run build: HASIMIO_CHROMIUM=/path/to/chromium node scripts/calendar-full-library-smoke.mjs
// No live services, app installation, or account. All HTTP is intercepted.
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('dist'),origin='https://hasimio-fixture.test',now=new Date(2027,0,2,12).getTime(),calls=[];
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const seed=id=>({id:'tt'+id,type:'series',name:'Fixture '+id});
const full=id=>({...seed(id),metadataFetchedAt:now,videos:[{id:'tt'+id+':1:2',title:'Episode '+id,season:1,episode:2,released:'2027-01-03'}]});
const source=(key,kind,titles)=>({key,kind,name:key,source:kind==='collection'?'fixed':'owned',status:'verified',editable:false,members:[],titles,unresolved:[],unmatched:0,rows:titles.length});
const pd=id=>({titleKey:'series:tt'+id,videoId:'tt'+id+':1:1',position:15,duration:20,completed:id===2,updatedAt:now});
const categories=[source('collection','collection',[full(4),full(1)]),source('list:5','list',[seed(5)])];
const data={'hasimio:library':[full(1)],'hasimio:progress-metadata:v1':[full(2),full(3)],'hasimio:playback-progress:v1':{'series:tt2:1:1':pd(2),'series:tt3:1:1':pd(3)},'hasimio:trakt-categories:v1':{version:1,categories}};
const browser=await chromium.launch({...(process.env.HASIMIO_CHROMIUM?{executablePath:process.env.HASIMIO_CHROMIUM}:{}),headless:true});
try{
 const ctx=await browser.newContext({viewport:{width:1366,height:900}}),p=await ctx.newPage();p.setDefaultTimeout(15000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url()),id=/\/meta\/series\/tt(\d+)\.json$/.exec(u.pathname);
   if(id){calls.push(Number(id[1]));return r.fulfill({json:{meta:full(Number(id[1]))}});}
   if(u.origin!==origin)return r.abort();
   if(u.pathname.startsWith('/api/'))return r.fulfill({json:{metas:[]}});
   const file=resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!file.startsWith(root+sep))return r.abort();
   try{return await r.fulfill({contentType:mime[extname(file)]??'application/octet-stream',body:await readFile(file)});}catch{return r.fulfill({status:404,body:''});}
 });
 await ctx.addInitScript(data=>{Object.entries(data).forEach(([k,v])=>localStorage.setItem(k,JSON.stringify(v)));},data);
 await p.clock.setFixedTime(new Date(now));await p.goto(origin+'/');await p.locator('nav button[aria-label="Calendar"]:visible').first().click();
 await p.getByRole('button',{name:'5 with upcoming dates',exact:true}).waitFor();await p.getByRole('button',{name:'5 with upcoming dates',exact:true}).click();
 const list=p.getByRole('dialog',{name:'All upcoming titles'});await list.waitFor();assert.equal(await list.locator('.cal-tracked-title').count(),5);
 assert.equal(await list.getByRole('strong').count().catch(()=>-1),5);
 assert.match(await list.innerText(),/Fixture 5/);assert(calls.includes(5),'list-only title should be fetched');
 await list.getByRole('button',{name:'Close tracked titles'}).click();await p.locator('[data-calendar-day="3"]').click();assert.equal(await p.locator('.cal-agenda-item').count(),5);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:library')).length),1);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('hasimio:trakt-categories:v1')).categories.length),2);
 assert.deepEqual(errors,[]);console.log('PASS actual app: all 5 unique titles in Calendar from four sources, list-only date hydrated, clickable all-upcoming and day agenda, no mutations or page errors.');
}finally{await browser.close();}
