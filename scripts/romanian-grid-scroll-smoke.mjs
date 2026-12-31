// Independent offline regression: expanded Romanian shelves must page when
// the last poster is reached, even when each poster has a sibling Save menu.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const root=process.cwd(),require=createRequire(import.meta.url);
await mkdir('.cache',{recursive:true});
const dir=await mkdtemp(path.resolve('.cache','romanian-grid-scroll-'));
const file=path.join(dir,'fixture.tsx');
const relative='/'+path.relative(root,file).split(path.sep).join('/');
await writeFile(file,`
import React from 'react';
import {createRoot} from 'react-dom/client';
import Poster from '/src/Poster';
import MediaShelf from '/src/MediaShelf';
import '/src/styles.css';import '/src/interface-palette.css';
window.scans=0;
function Fixture(){return <><div style={{height:32}}/><MediaShelf wrap availabilityMode title="Romanian Series" hasMore onMore={async ()=>{window.scans++;return true;}}>{Array.from({length:28},(_,index)=><Poster key={index} meta={{id:'fixture-'+index,name:'Title '+index,releaseInfo:'2005',type:'series',poster:location.origin+'/cover.svg'}} saved={index===0} onClick={()=>{}} onToggleSave={()=>{}} onToggleWatched={()=>{}}/>)}</MediaShelf></>}
createRoot(document.getElementById('root')).render(<Fixture/>);
`);
let server,electron;
try{
 server=await createServer({configFile:false,plugins:[react(),{name:'romanian-grid-fixture',configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  if(req.url==='/fixture.html'){res.setHeader('content-type','text/html');return res.end(await vite.transformIndexHtml(req.url,'<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="'+relative+'"></script>'));}
  if(req.url==='/cover.svg'){res.setHeader('content-type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="100%" height="100%" fill="#567"/></svg>');}
  next();})}}],cacheDir:path.join(dir,'vite'),optimizeDeps:{entries:[file]},server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**']},fs:{allow:[root,await realpath('node_modules/@fontsource-variable/dm-sans'),await realpath('node_modules/@fontsource-variable/manrope'),path.dirname(require.resolve('vite/package.json'))]}}});
 await server.listen();
 const origin='http://127.0.0.1:'+server.httpServer.address().port;
 const runner=path.join(dir,'main.cjs');
 await writeFile(runner,`const {app,BrowserWindow,session}=require('electron');app.commandLine.appendSwitch('mute-audio');app.setPath('userData',${JSON.stringify(path.join(dir,'profile'))});app.whenReady().then(()=>{session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:/^https?:/.test(d.url)&&new URL(d.url).origin!==${JSON.stringify(origin)}}));const w=new BrowserWindow({show:false,width:1050,height:700,webPreferences:{backgroundThrottling:false}});w.webContents.setAudioMuted(true);w.loadURL(${JSON.stringify(origin+'/fixture.html')});});`);
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 electron=await _electron.launch({executablePath:require('electron'),args:[runner],env});
 const page=await electron.firstWindow();page.setDefaultTimeout(10000);await page.emulateMedia({reducedMotion:'reduce'});
 const cards=page.locator('.poster-row.wrap .poster-card');
 await cards.nth(27).waitFor({state:'attached'});
 assert.equal(await page.locator('.poster-row.wrap .poster-slot .poster-save').count(),28);
 await page.evaluate(()=>window.scrollTo(0,40));await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.scans),0,'Reading the beginning must not scan the next batch');
 await cards.last().evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
 await page.waitForFunction(()=>window.scans===1);
 await page.waitForTimeout(1300);
 assert.equal(await page.evaluate(()=>window.scans),1,'No repeated empty-result paging loop');
 console.log('PASS 28 expanded Romanian posters: last real poster triggers one next source scan, regardless of sibling quick actions; early scroll and empty result do not trigger runaway paging.');
}finally{await electron?.close();await server?.close();}
