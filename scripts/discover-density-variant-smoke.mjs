// Actual desktop entrypoint; hidden muted Electron, no provider calls, isolated profile.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const root=process.cwd(),require=createRequire(import.meta.url),baseline=process.argv.includes('--baseline');
await mkdir(path.resolve('.cache'),{recursive:true});
const dir=await mkdtemp(path.resolve('.cache/discover-density-variant-qa-'));
console.log('Captures: '+dir);
let server,electron,origin;
const count=12,perShelf=30;
const catalogs=Array.from({length:count},(_,i)=>({id:i===0?'popular':'shelf'+i,type:'movie',name:'Fixture movies '+(i+1),extra:[]}));
try{
 server=await createServer({configFile:false,plugins:[react(),{name:'offline-nav-fixture',configureServer(vite){vite.middlewares.use((req,res,next)=>{
  if(req.url?.startsWith('/fixture/catalog/movie/shelf')||req.url?.startsWith('/fixture/catalog/movie/popular')){const i=Number(req.url.match(/shelf(\d+)/)?.[1]??0),items=Array.from({length:perShelf},(_,j)=>({id:'tt'+String(70000000+i*perShelf+j),type:'movie',name:'Sample title '+i+'-'+j,releaseInfo:'2025',description:'Original fixture for offline layout performance testing.',genres:['Drama','Adventure'],imdbRating:'7.5',poster:origin+'/fixture-art.svg',background:origin+'/fixture-art.svg',runtime:'100 min'}));res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({metas:items,hasMore:false}));return;}
  if(req.url==='/fixture-art.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'}).end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#2e465d"/><circle cx="490" cy="70" r="38" fill="#c89b73"/><path d="M0 245 126 116 221 247 326 130 450 260 555 152 640 230V360H0" fill="#141c24"/></svg>');return;}
  if(req.url==='/seed.html'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta charset="utf-8"><title>Offline QA</title>');return;}
  if(req.url?.startsWith('/api/')){res.writeHead(200,{'Content-Type':'application/json'}).end('{}');return;}
  next();
 })}}],cacheDir:path.join(dir,'vite'),optimizeDeps:{entries:['index.html']},logLevel:'error',clearScreen:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[root,await realpath('node_modules')]}}});
 await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
 const runner=path.join(dir,'main.cjs');
 await writeFile(runner,'const {app,BrowserWindow,session,ipcMain}=require("electron");app.commandLine.appendSwitch("mute-audio");app.setPath("userData",'+JSON.stringify(path.join(dir,'profile'))+');app.whenReady().then(()=>{ipcMain.handle("hasimio:update-state",()=>({status:"idle",current:"1.0.7"}));ipcMain.handle("hasimio:window-state",()=>({maximized:false,fullscreen:false}));session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('+JSON.stringify(origin+'/')+')&&!d.url.startsWith("data:")&&!d.url.startsWith("blob:")&&!d.url.startsWith("about:")}));global.win=new BrowserWindow({width:1440,height:900,show:false,backgroundColor:"#141414",webPreferences:{offscreen:true,backgroundThrottling:false,preload:'+JSON.stringify(path.join(root,'electron/preload.cjs'))+',sandbox:true,contextIsolation:true}});global.win.webContents.setAudioMuted(true);global.win.webContents.setFrameRate(60);global.win.webContents.on("paint",()=>{});global.win.webContents.startPainting();global.win.loadURL('+JSON.stringify(origin+'/seed.html')+');});');
 electron=await _electron.launch({executablePath:require('electron'),args:[runner]});
 const page=await electron.firstWindow();page.setDefaultTimeout(20000);await page.emulateMedia({reducedMotion:'no-preference'});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1920,1080));
 await page.goto(origin+'/seed.html');await page.evaluate(({origin,catalogs})=>{localStorage.clear();localStorage.setItem('hasimio:settings',JSON.stringify({interfaceTheme:'crimson',muted:true}));localStorage.setItem('hasimio:collapse-navigation','false');const resume={id:'tt79999999',type:'movie',name:'Resume sample',releaseInfo:'2025',runtime:'100 min',poster:origin+'/fixture-art.svg',background:origin+'/fixture-art.svg',description:'Original fixture',metadataFetchedAt:Date.now(),episodeDatesVersion:2};localStorage.setItem('hasimio:library',JSON.stringify([resume]));localStorage.setItem('hasimio:playback-progress:v1',JSON.stringify({'movie:tt79999999':{position:240,duration:6000,completed:false,updatedAt:Date.now(),titleKey:'movie:tt79999999',videoId:'tt79999999'}}));localStorage.setItem('hasimio:addons',JSON.stringify([{url:origin+'/fixture/manifest.json',manifest:{id:'org.fixture.performance',name:'Offline fixture',version:'1.0.0',description:'Synthetic layout data',types:['movie'],resources:['catalog'],catalogs},enabled:true}]))},{origin,catalogs});await page.goto(origin+'/');await page.locator('.media-shelf .poster-card').nth(30).waitFor();await page.waitForTimeout(500);
 for(let i=0;i<5;i++){const more=page.getByRole('button',{name:'Show more shelves'});if(await more.count())await more.evaluate(e=>e.click());await page.waitForTimeout(100);}
 await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(500);const totals=await page.evaluate(()=>({shelves:document.querySelectorAll('.media-shelf').length,cards:document.querySelectorAll('.poster-card').length,visibleCards:[...document.querySelectorAll('.poster-card')].filter(e=>{const r=e.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0}).length}));console.log('Populated actual Discover',totals);assert(totals.cards>=150&&totals.shelves>=8);
 const selectors={normal:'.media-shelf .poster-row:not(.wrap,.wide-row,.ranked-row)',ranked:'.media-shelf .poster-row.ranked-row',wide:'.media-shelf .poster-row.wide-row'};
 await page.locator(selectors.wide).waitFor();await page.locator(selectors.ranked).waitFor();
 const coords=()=>page.evaluate(selectors=>Object.fromEntries(Object.entries(selectors).map(([name,s])=>{const row=document.querySelector(s),art=row.querySelector('.poster-image'),a=art.getBoundingClientRect(),r=row.getBoundingClientRect();return [name,{width:a.width,height:a.height,rowWidth:r.width,cardY:a.y,scroll:row.scrollLeft,visibleEstimate:r.width/(a.width+parseFloat(getComputedStyle(row).columnGap))}]})),selectors);
 const shot=async(name)=>{const cap=await electron.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));await writeFile(path.join(dir,name+'.png'),Buffer.from(cap,'base64'));};
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const [w,h] of [[1920,1080],[1440,900],[960,640]]){
   await electron.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(size.w,size.h),{w,h});await page.waitForTimeout(100);
   for(const density of ['Small','Medium','Large']){await page.evaluate(()=>window.scrollTo(0,0));await page.getByRole('button',{name:'Filters and display'}).click();await page.getByRole('button',{name:density+' cards',exact:true}).click();await page.getByRole('button',{name:'Close filters'}).click();await page.waitForTimeout(80);assert.equal(await page.evaluate(()=>document.documentElement.dataset.cardSize),density.toLowerCase());
      const a=await coords();if(w===1920&&density==='Medium'){await page.locator(selectors.normal).first().evaluate(e=>e.scrollIntoView({block:'center'}));await shot('stable-posters-expanded');}
      await page.getByRole('button',{name:'Collapse navigation'}).click();await page.getByRole('button',{name:'Expand navigation'}).waitFor();const b=await coords();
      for(const type of Object.keys(a)){assert(Math.abs(a[type].width-b[type].width)<.2&&Math.abs(a[type].height-b[type].height)<.2,`${w} ${density} ${type} fixed dimensions ${JSON.stringify([a[type],b[type]])}`);assert(b[type].rowWidth>a[type].rowWidth+100,`${type} reveals additional shelf width`);assert(b[type].visibleEstimate>a[type].visibleEstimate);}
      if(w===1920&&density==='Medium'){await shot('stable-posters-collapsed');}
      await page.getByRole('button',{name:'Expand navigation'}).click();await page.getByRole('button',{name:'Collapse navigation'}).waitFor();const c=await coords();for(const type of Object.keys(a))assert(Math.abs(a[type].width-c[type].width)<.2&&Math.abs(a[type].height-c[type].height)<.2);
      console.log(w,h,density,JSON.stringify(Object.fromEntries(Object.entries(a).map(([k,v])=>[k,{width:v.width,height:v.height,expanded:v.visibleEstimate,collapsed:b[k].visibleEstimate}]))));
   }
 }
 await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,900));await page.waitForTimeout(100);await page.locator(selectors.normal).first().evaluate(el=>{el.scrollIntoView({block:'center'});el.scrollLeft=240;});const anchor=await page.evaluate(sel=>({y:window.scrollY,x:document.querySelector(sel).scrollLeft}),selectors.normal);await page.getByRole('button',{name:'Collapse navigation'}).click();const after=await page.evaluate(sel=>({y:window.scrollY,x:document.querySelector(sel).scrollLeft}),selectors.normal);assert(Math.abs(after.y-anchor.y)<1&&Math.abs(after.x-anchor.x)<1,'scroll position remains stable');console.log('PASS nine density/window combinations, normal/ranked/Continue Watching art size stable, horizontal and vertical scroll preserved.');

 assert.deepEqual(errors,[]);
}finally{await electron?.close();await server?.close();}
