// Actual Player with a silent locally generated clip, real Electron input and
// no provider, tracker, copyrighted media, installed profile or audio output.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,readFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import ffmpeg from 'ffmpeg-static';
import {_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const root=process.cwd(),require=createRequire(import.meta.url);
await mkdir(path.resolve('.cache'),{recursive:true});
const dir=await mkdtemp(path.resolve('.cache/seek-crest-qa-'));
console.log('Captures: '+dir);
let server,electron,origin;
const cases=[
 {name:'X-Men',id:'tt0120903',crest:'xmen'},
 {name:'Star Wars',id:'tt0076759',crest:'star-wars'},
 {name:'Middle-earth',id:'tt0120737',crest:'lotr'},
 {name:'Harry Potter',id:'tt0241527',crest:'harry-potter'},
 {name:'HBO Harry Potter',id:'tt13918446',type:'series',crest:'harry-potter'},
 {name:'The Ninth Jedi',id:'tt43337681',type:'series',crest:'star-wars'},
 {name:'Batman',id:'tt0372784',crest:'bat'},
 {name:'DC (default)',id:'tt5950044'},
 {name:'Spider-Man',id:'tt2250912',crest:'spider'},
 {name:'John Wick (default)',id:'tt2911666'},
 {name:'Fantastic Four',id:'tt10676052',crest:'fantastic-four'},
 {name:'Captain America',id:'tt0458339',crest:'captain-america'},
 {name:'Iron Man',id:'tt0371746',crest:'iron-man'},
 {name:'Punisher',id:'tt5675620',type:'series',crest:'punisher'},
 {name:'Avengers Doomsday',id:'tt21357150',crest:'avengers'},
 {name:'Deadpool and Wolverine',id:'tt6263850',crest:'deadpool'},
 {name:'SHIELD',id:'tt2364582',type:'series',crest:'shield'},
 {name:'Black Panther (default)',id:'tt1825683'},
 {name:'Daredevil (default)',id:'tt3322312',type:'series'},
 {name:'Thor (default)',id:'tt0800369'},
];
const fixture=[
 "import React from 'react';import {createRoot} from 'react-dom/client';import Player from '/src/Player.tsx';",
 "import '/src/styles.css';import '/src/controls.css';import '/src/interface-palette.css';import '/src/playback-palette.css';import {applyInterfaceTheme} from '/src/interface-palette';import {defaultSettings} from '/src/preferences';",
 "const query=new URLSearchParams(location.search),id=query.get('id'),title=query.get('name'),type=query.get('type')||'movie';",
 "applyInterfaceTheme({...defaultSettings,muted:true});",
 "const dialog=document.querySelector('dialog');dialog.showModal();",
 "createRoot(dialog).render(<Player stream={{name:'Generated silent fixture',url:location.origin+'/offline.webm'}} title={title} titleKey={type+':'+id} videoId={type==='series'?id+':1:2':id} durationHint={30} onClose={()=>{}}/>);"
].join('\n');
try{
 const clip=path.join(dir,'silent.webm');
 await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=0x465361:s=480x270:r=12','-t','30','-an','-c:v','libvpx','-b:v','64k',clip],{windowsHide:true});
 const media=await readFile(clip);
 server=await createServer({configFile:false,plugins:[react(),{name:'seek-fixture',configureServer(vite){vite.middlewares.use((req,res,next)=>{
  if(req.url?.startsWith('/qa-seek.html')){void vite.transformIndexHtml(req.url,'<!doctype html><meta charset="utf-8"><dialog class="detail-dialog playback-dialog"></dialog><script type="module" src="/qa-seek.jsx"></script>').then(html=>res.writeHead(200,{'Content-Type':'text/html'}).end(html));return;}
  if(req.url==='/offline.webm'){
   const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||''),from=range?Number(range[1]):0,to=range&&range[2]?Math.min(Number(range[2]),media.length-1):media.length-1;
   if(from>=media.length){res.writeHead(416,{'content-range':'bytes */'+media.length});return res.end();}
   res.writeHead(range?206:200,{'content-type':'video/webm','accept-ranges':'bytes','content-length':to-from+1,...(range?{'content-range':'bytes '+from+'-'+to+'/'+media.length}:{})});res.end(media.subarray(from,to+1));return;
  }
  if(req.url?.startsWith('/api/')){res.writeHead(200,{'Content-Type':'application/json'}).end('{}');return;}
  next();
 })},resolveId(id){if(id==='/qa-seek.jsx')return id;},load(id){if(id==='/qa-seek.jsx')return fixture;}}],cacheDir:path.join(dir,'vite'),optimizeDeps:{entries:['index.html']},logLevel:'error',clearScreen:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[root,await realpath('node_modules')]}}});
 await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
 const runner=path.join(dir,'main.cjs');
 await writeFile(runner,'const {app,BrowserWindow,session}=require("electron");app.commandLine.appendSwitch("mute-audio");app.commandLine.appendSwitch("autoplay-policy","no-user-gesture-required");app.setPath("userData",'+JSON.stringify(path.join(dir,'profile'))+');app.whenReady().then(()=>{session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('+JSON.stringify(origin+'/')+')&&!d.url.startsWith("data:")&&!d.url.startsWith("blob:")&&!d.url.startsWith("about:")}));global.win=new BrowserWindow({width:1440,height:900,show:false,webPreferences:{backgroundThrottling:false}});global.win.webContents.setAudioMuted(true);global.win.loadURL("about:blank");});');
 electron=await _electron.launch({executablePath:require('electron'),args:[runner]});
 const page=await electron.firstWindow();page.setDefaultTimeout(20000);await page.emulateMedia({reducedMotion:'reduce'});
 const shot=async(name)=>{const box=await page.locator('.cinema-bottom').boundingBox();const rect={x:Math.floor(box.x),y:Math.floor(box.y),width:Math.ceil(box.width),height:Math.ceil(box.height)};const image=await electron.evaluate(async({BrowserWindow},rect)=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(rect)).toPNG().toString('base64'),rect);assert(image.length>100);await writeFile(path.join(dir,name+'.png'),Buffer.from(image,'base64'));};
 const check=async(crest)=>page.evaluate(crest=>{
  const wrap=document.querySelector('.cinema-seek'),r=wrap.getBoundingClientRect(),slider=wrap.querySelector('input'),s=slider.getBoundingClientRect(),m=wrap.querySelector('.cinema-seek-crest'),pct=Number(slider.value)/Number(slider.max),expected=s.left+6.5+(s.width-13)*pct,b=m?.getBoundingClientRect();
  return {crest:wrap.dataset.seekMarker,expected,center:b?b.left+b.width/2:undefined,markerWidth:b?.width,artCrest:m?.dataset.crestArt,borderRadius:m?getComputedStyle(m).borderRadius:undefined,overflow:m?getComputedStyle(m).overflow:undefined,artLoaded:Boolean(m?.querySelector('img')?.complete&&m?.querySelector('img')?.naturalWidth),pointer:m?getComputedStyle(m).pointerEvents:undefined,aria:m?.getAttribute('aria-hidden'),value:Number(slider.value),max:Number(slider.max),inputHeight:s.height,rangeWidth:s.width,rangeType:slider.type,present:!!m,foreground:m?getComputedStyle(m).color:undefined,outline:getComputedStyle(slider).outlineStyle,video:document.querySelector('video').currentTime};
 },crest);
 const position=async(target)=>{await page.waitForFunction(t=>{const el=document.querySelector('.cinema-seek input');return el&&Math.abs(Number(el.value)-t)<.35},target);return check();};
 for(const item of cases){
  await page.goto(origin+'/qa-seek.html?id='+item.id+'&name='+encodeURIComponent(item.name)+'&type='+(item.type||'movie'));
  const range=page.getByRole('slider',{name:'Seek video'});
  await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2&&Number(document.querySelector('.cinema-seek input')?.max)>25);
  await page.locator('video').evaluate(v=>v.pause());await range.focus();await page.keyboard.press('Home');await position(0);
  let state=await check();assert.equal(state.crest,item.crest);assert.equal(state.rangeType,'range');assert.equal(state.inputHeight,44);
  assert.equal(state.present,!!item.crest);
  if(item.crest){assert.equal(state.pointer,'none');assert.equal(state.aria,'true');assert.equal(state.markerWidth,26);assert.equal(state.artCrest,item.crest);assert.equal(state.artLoaded,true);if(['harry-potter','star-wars'].includes(item.crest)){assert.equal(state.borderRadius,'50%');assert.equal(state.overflow,'hidden');}assert(Math.abs(state.center-state.expected)<.8,JSON.stringify(state));}
  const box=await range.boundingBox();await page.mouse.click(box.x+box.width*.5,box.y+box.height/2);
  state=await position(15);
  if(item.crest){assert(Math.abs(state.center-state.expected)<.8,JSON.stringify(state));assert.equal(state.artLoaded,true);}
  assert(Math.abs(state.video-15)<.6,JSON.stringify(state));
  await page.mouse.move(10,10);await shot(item.name.replace(/[^A-Za-z0-9]+/g,'-'));
  if(item.crest){
    await range.focus();await page.keyboard.press('ArrowRight');await page.waitForFunction(()=>Number(document.querySelector('.cinema-seek input').value)>15);
    const actual=await check();assert(Math.abs(actual.center-actual.expected)<.8,JSON.stringify(actual));
  }
  if(item.crest==='xmen'){
    // Pointer drag must keep preview aligned and commit the underlying value.
    await page.mouse.move(box.x+box.width*.5,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*.75,box.y+box.height/2,{steps:10});
    const during=await check();assert(Math.abs(during.value-22.5)<.5,JSON.stringify(during));assert(Math.abs(during.center-during.expected)<.8,JSON.stringify(during));await page.mouse.up();await position(22.5);
    await page.getByRole('button',{name:'Enter fullscreen'}).click();await page.waitForFunction(()=>!!document.fullscreenElement);
    const full=await check();assert(Math.abs(full.center-full.expected)<.8,JSON.stringify(full));await shot('xmen-fullscreen');
    await page.evaluate(()=>document.exitFullscreen());
    await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(640,420));
    const mini=await check();assert(Math.abs(mini.center-mini.expected)<.8,JSON.stringify(mini));
    await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1440,900));
  }
  console.log('PASS '+item.name+': '+(item.crest||'normal circle')+', native pointer + keyboard range, exact marker travel when active');
 }
 console.log('PASS actual Electron player with silent generated media, all approved collection examples and default circles, fullscreen and compact window.');
}finally{await electron?.close();await server?.close();}