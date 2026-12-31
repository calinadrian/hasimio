// Offline Chromium regression for the real Android entry, shared player and desktop controls.
// Uses loopback-only Vite without the engine, fresh browser contexts, and a synthetic UI profile.
// BROWSER_EXE overrides local Playwright Chromium or installed Windows Edge/Chrome.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,readdir,rm,realpath,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import ffmpeg from 'ffmpeg-static';
import {chromium,_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';

const root=fileURLToPath(new URL('../',import.meta.url));
const temp=await mkdtemp(path.join(tmpdir(),'hasimio-controls-'));
const clip=path.join(temp,'silent.webm');
await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black:s=320x180:r=8','-t','30','-an','-c:v','libvpx','-b:v','64k',clip],{windowsHide:true});
const movie=await readFile(clip);
// A second local clip exercises the HLS-specific Live TV player, not a real channel.
await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=navy:s=320x180:r=8','-t','24','-an','-c:v','libx264','-pix_fmt','yuv420p','-g','16','-sc_threshold','0','-f','hls','-hls_time','2','-hls_list_size','0','-hls_segment_filename',path.join(temp,'channel-%03d.ts'),path.join(temp,'channel.m3u8')],{windowsHide:true});
const segments=new Map(await Promise.all((await readdir(temp)).filter(name=>/^channel(?:-\d+\.ts|\.m3u8)$/.test(name)).map(async name=>['/local-hls/'+name,await readFile(path.join(temp,name))])));

async function chromiumPath(){
 if(process.env.BROWSER_EXE)return process.env.BROWSER_EXE;
 const candidates=[chromium.executablePath()];
 if(process.platform==='win32')for(const base of [process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean)){
  candidates.push(path.join(base,'Microsoft/Edge/Application/msedge.exe'),path.join(base,'Google/Chrome/Application/chrome.exe'));
 }
 for(const file of candidates)try{await access(file);return file;}catch{/* try next local installation */}
 throw Error('A Chromium browser is required. Set BROWSER_EXE to an installed Edge/Chrome or install the Playwright Chromium runtime.');
}
const browser=await chromium.launch({executablePath:await chromiumPath(),headless:true});
const withElectron=process.argv.includes('--electron');
const tested=[];
const ok=name=>{tested.push(name);console.log('PASS '+name);};
const fixture=`import React from 'react';import {createRoot} from 'react-dom/client';
import Player from '/src/Player.tsx';import {handleAndroidBack} from '/src/android/back.ts';import {installAndroidRemote} from '/src/android/remote.ts';
import '/src/styles.css';import '/src/shell.css';import '/src/android/mobile.css';import '/src/controls.css';
if(window.HasimioAndroid.isTelevision()){const remote=installAndroidRemote(()=>true);window.hasimioAndroidBack=full=>handleAndroidBack(remote.exitField,full);}
const dialog=document.querySelector('dialog');dialog.showModal();
createRoot(dialog).render(React.createElement(Player,{
title:'Offline test',stream:{name:'Offline test',url:location.origin+'/offline.webm'},durationHint:30,onClose:()=>window.closedPlayer=true,
onSeek:()=>{},panels:{},subtitleSelection:{choose(){},choice:{kind:'off'}}
}));`;
const liveFixture=`import React from 'react';import {createRoot} from 'react-dom/client';import LiveVideo from '/src/LiveVideo.tsx';
import {handleAndroidBack} from '/src/android/back.ts';import {installAndroidRemote} from '/src/android/remote.ts';
import '/src/styles.css';import '/src/live-tv.css';import '/src/controls.css';
const tv=window.HasimioAndroid.isTelevision();const remote=installAndroidRemote(()=>tv);
window.hasimioAndroidBack=full=>handleAndroidBack(remote.exitField,full);
createRoot(document.querySelector('#stage')).render(React.createElement(LiveVideo,{url:location.origin+'/local-hls/channel.m3u8',onLoading(){},onError(){window.liveFixtureError=true}}));`;
async function testPlatform(android,fn,desktopElectron=withElectron){
 const server=await createServer({root,configFile:false,plugins:[react(),{name:'mock-player-transport',
 configureServer(s){s.middlewares.use((req,res,next)=>{
   if(segments.has(req.url)){res.setHeader('content-type',req.url.endsWith('.m3u8')?'application/vnd.apple.mpegurl':'video/mp2t');res.end(segments.get(req.url));return;}
   if(req.url==='/qa-live.html'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main class="live-tv-page"><button id="outside">Channels</button><div class="live-tv-stage" id="stage"></div></main><script type="module" src="/qa-live.js"></script>');return;}
   if(req.url==='/offline.webm'){
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');const from=range?Number(range[1]):0,to=range&&range[2]?Math.min(Number(range[2]),movie.length-1):movie.length-1;
    if(from>to){res.writeHead(416,{'content-range':'bytes */'+movie.length});res.end();return;}
    res.writeHead(range?206:200,{'content-type':'video/webm','accept-ranges':'bytes','content-length':to-from+1,...(range?{'content-range':'bytes '+from+'-'+to+'/'+movie.length}:{})});res.end(movie.subarray(from,to+1));return;
   }
   if(req.url?.split('?')[0]==='/qa-player.html'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><dialog class="detail-dialog playback-dialog"></dialog><script type="module" src="/@vite/client"></script><script type="module" src="/@react-refresh"></script><script type="module" src="/qa-controls.js"></script>');return;}next();});},
 resolveId(id){if(id==='/qa-controls.js'||id==='/qa-live.js')return id;},load(id){if(id==='/qa-controls.js')return fixture;if(id==='/qa-live.js')return liveFixture;}
 }],optimizeDeps:{entries:[android?'android.html':'index.html']},cacheDir:path.join(temp,android?'android':'desktop'),logLevel:'error',clearScreen:false,
 define:{'import.meta.env.VITE_ANDROID':JSON.stringify(android?'true':'false'),'import.meta.env.VITE_WEBOS':'"false"'},
 server:{host:'127.0.0.1',port:0,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},hmr:false}});
 let context,electron;
 try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
  if(!android&&desktopElectron){
   // An actual native renderer/preload, but a hidden disposable window with no
   // production engine, profile, updater, or credentials.
   const main=path.join(temp,'ui-check.cjs');
   await writeFile(main,`const {app,ipcMain,BrowserWindow}=require('electron');
   app.whenReady().then(()=>{ipcMain.handle('hasimio:update-state',()=>({status:'idle',current:'0.1.126'}));
    ipcMain.handle('hasimio:window-state',()=>({maximized:false,fullscreen:false}));
    global.win=new BrowserWindow({width:1440,height:900,show:false,backgroundColor:'#000000',frame:process.platform!=='win32',
      webPreferences:{preload:${JSON.stringify(path.join(root,'electron/preload.cjs'))},sandbox:true,contextIsolation:true}});
    global.win.loadURL('about:blank');});`);
   electron=await _electron.launch({executablePath:createRequire(import.meta.url)('electron'),args:['--user-data-dir='+path.join(temp,'profile'),main]});
   context=electron.context();
  }else context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await context.addInitScript(({android})=>{
   window.testRemote=false;const tv=android&&!location.search.includes('phone');
   window.HasimioAndroid={isTelevision:()=>tv,isRemoteInput:()=>window.testRemote,state:()=>'{"status":"idle","current":"0.1.126"}',check(){},install(){}};
   if(android&&['/qa-player.html','/qa-live.html'].includes(location.pathname))document.addEventListener('readystatechange',()=>{document.documentElement.classList.add('hasimio-android');document.documentElement.classList.toggle('hasimio-android-tv',tv)},{once:true});
   // React plugin normally injects these in transformed HTML.
   window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
  },{android});
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.protocol==='data:'||url.protocol==='blob:')return route.continue();
   if(url.origin!==origin&&route.request().resourceType()==='script')return route.fulfill({status:200,contentType:'text/javascript',body:''});
   if(url.origin!==origin||url.pathname.startsWith('/api/'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({metas:[],videos:[],channels:[],items:[]})});
   return route.continue();
  });
  const page=electron?await electron.firstWindow():await context.newPage();page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack||err.message);});
  await fn(page,origin);
  assert.deepEqual(errors,[],'no uncaught runtime errors');
 }finally{if(electron)await electron.close();else await context?.close();await server.close();}
}
const focused=(p,s)=>p.evaluate(sel=>document.activeElement?.matches(sel)??false,s);
async function waitFocus(p,s){await p.waitForFunction(sel=>document.activeElement?.matches(sel),s);}
let pendingError;
try{
 if(!process.argv.includes('--desktop-only'))await testPlatform(true,async(p,origin)=>{
  await p.goto(origin+'/android.html');const search=p.locator('.search input');await search.waitFor();
  await p.locator('nav button.active:visible').first().focus();await search.focus();await search.fill('fjord');
  await p.keyboard.press('End');await p.keyboard.press('ArrowLeft');assert.equal(await search.evaluate(el=>el.selectionStart),4);
  await p.keyboard.press('ArrowDown');assert.equal(await focused(p,'.search input'),false);assert.equal(await search.inputValue(),'fjord');
  await search.focus();assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),true);
  assert.equal(await focused(p,'body,.search input'),false);ok('TV Search keeps text and caret; Down and native Back both leave on a control');
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),true);
  assert.equal(await search.inputValue(),'');assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),false);
  ok('Back from search results clears the query before offering to quit at home');
  const poster=p.locator('.poster-card:visible').first();await poster.waitFor();
  await poster.focus();const posterName=await poster.textContent();await p.keyboard.press('Enter');
  const dialog=p.locator('dialog.detail-dialog[open]');await dialog.waitFor();
  await p.keyboard.press('ArrowDown');assert(await focused(p,'dialog.detail-dialog *'));
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),true);
  await dialog.waitFor({state:'hidden'});await waitFocus(p,'.poster-card');assert.equal(await p.evaluate(()=>document.activeElement.textContent),posterName);
  ok('TV remote stays inside title details; Back restores the same poster');
  await p.locator('.sidebar nav button[aria-label="Live TV"]').click();
  const channelSearch=p.getByRole('searchbox',{name:'Search channels'});await channelSearch.fill('cartoon');
  await p.keyboard.press('ArrowDown');await waitFocus(p,'.live-tv-channel-select');
  assert.match(await p.evaluate(()=>document.activeElement.textContent),/Cartoon Network/i);
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),true);
  assert.equal(await channelSearch.inputValue(),'');assert.equal(await p.locator('.sidebar nav button.active').getAttribute('aria-label'),'Live TV');
  ok('Channel Search moves straight to its matching channel, and Back clears the filter without leaving Live TV');
  await p.goto(origin+'/android.html?phone');await search.waitFor();await search.focus();await search.fill('phone');
  await p.keyboard.press('ArrowDown');assert(await focused(p,'.search input'));
  await p.evaluate(()=>window.testRemote=true);await p.keyboard.press('ArrowDown');assert.equal(await focused(p,'.search input'),false);
  ok('Phone text editing is unchanged; connecting a D-pad enables navigation');
  await p.setViewportSize({width:393,height:873});await p.getByRole('button',{name:'More',exact:true}).click();
  const sheet=p.locator('dialog.android-more[open]');await sheet.waitFor();assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),true);
  await sheet.waitFor({state:'hidden'});await waitFocus(p,'button[aria-label=More]');ok('Android phone Back dismisses More and restores its opener');
  for(const name of ['Discover','Library','Progress','Achievements','Calendar','Settings']){
    if(name==='Discover'||name==='Library')await p.locator('.android-tabs button[aria-label="'+name+'"]').click();
    else{
      await p.locator('.android-tabs button[aria-label="More"]').click();
      await p.locator('.android-more-links button[aria-label="'+name+'"]').click();
      await sheet.waitFor({state:'hidden'});
    }
    await p.locator('.app-shell>main[aria-busy=false]').waitFor();
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const dims=await p.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,
      tabs:Array.from(document.querySelectorAll('.android-tabs>button')).map(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.height>=44;})}));
    assert(dims.document<=dims.viewport+1,name+' overflows: '+JSON.stringify(dims));
    assert(dims.tabs.every(Boolean),name+' navigation is clipped or too small');
  }
  ok('Discover, Library, Progress, Achievements, Calendar and Settings fit an Android phone; bottom actions stay reachable');
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),true);
  await p.waitForSelector('.android-tabs button[aria-label="Discover"][aria-current="page"]');
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack()),false);
  ok('Android Back from a top-level page returns home without an accidental quit');
  await p.setViewportSize({width:1440,height:900});
  await p.goto(origin+'/qa-player.html');const vol=p.getByRole('slider',{name:'Volume'});await vol.waitFor();
  await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2);await p.locator('video').evaluate(v=>v.pause());
  const box=await p.locator('dialog').evaluate(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height,b:getComputedStyle(el).borderTopWidth,r:getComputedStyle(el).borderRadius}));
  assert.deepEqual(box,{w:1440,h:900,b:'0px',r:'0px'});
  const play=p.locator('.cinema-player');const playerBox=await play.boundingBox();
  assert.equal(playerBox?.width,1440);assert.equal(playerBox?.height,900);
  for(const [width,height] of [[1280,720],[1920,1080],[393,873]]){
    await p.setViewportSize({width,height});const bounds=await play.boundingBox();
    assert(bounds&&bounds.x===0&&bounds.y===0&&bounds.width===width&&bounds.height===height,'playback surface does not fill '+width+'x'+height);
  }
  await p.setViewportSize({width:1440,height:900});ok('Video has zero outer gutter at 720p, 1080p and portrait phone sizes');
  const mute=p.locator('.cinema-volume button');
  await mute.focus();await p.keyboard.press('ArrowRight');await waitFocus(p,'.cinema-volume input');
  const before=Number(await vol.inputValue());await p.keyboard.press('ArrowLeft');assert(Number(await vol.inputValue())<before);
  await p.keyboard.press('ArrowUp');assert.equal(await focused(p,'.cinema-volume input'),false);
  await vol.focus();await p.keyboard.press('Escape');await waitFocus(p,'.cinema-volume button');assert.equal(await p.evaluate(()=>Boolean(window.closedPlayer)),false);
  ok('Volume is reachable, Left changes level, Up and Escape leave without closing playback');
  await p.keyboard.press('Tab');await mute.focus();assert.equal(await mute.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
  await play.evaluate(el=>el.requestFullscreen());await vol.focus();await p.keyboard.press('ArrowDown');assert.equal(await focused(p,'.cinema-volume input'),false);
  await p.getByRole('button',{name:'Audio and dub options'}).click();await p.getByRole('button',{name:'Close player menu'}).waitFor();
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack(true)),true);await p.getByRole('button',{name:'Close player menu'}).waitFor({state:'hidden'});
  await waitFocus(p,'button[aria-label="Audio and dub options"]');assert.equal(await p.evaluate(()=>Boolean(document.fullscreenElement)),true);
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack(true)),false);ok('Native Back closes the fullscreen player menu first and restores its opener');
  await p.evaluate(()=>document.exitFullscreen());
  await p.getByRole('button',{name:'Playback settings',exact:true}).click();
  await p.getByRole('heading',{name:'Remote controls',exact:true}).waitFor();
  const toggle=p.getByRole('checkbox',{name:/Play the next episode/});await toggle.focus();
  const wasChecked=await toggle.isChecked();await p.keyboard.down('Enter');await p.keyboard.down('Enter');await p.keyboard.up('Enter');
  assert.equal(await toggle.isChecked(),!wasChecked,'Remote OK should change the checkbox');
  await p.getByRole('button',{name:'Close player menu'}).click();ok('TV OK can change playback checkboxes, not just focus them');
  await mute.focus();await p.locator('video').evaluate(v=>v.play());
  await p.waitForFunction(()=>document.querySelector('.cinema-player:not(.controls-visible)')&&!document.querySelector('video').paused,null,{timeout:10000});
  const focusBefore=await p.evaluate(()=>document.activeElement?.getAttribute('aria-label'));
  await p.keyboard.press('ArrowRight');await p.waitForSelector('.cinema-player.controls-visible');
  assert.equal(await p.evaluate(()=>document.activeElement?.getAttribute('aria-label')),focusBefore);
  assert(await p.locator('video').evaluate(v=>!v.paused&&v.currentTime>0));
  ok('Playing local video hides idle TV chrome; first D-pad press wakes controls without acting');
  ok('Player fills the TV, control focus ring survives, D-pad works in fullscreen');
  await p.setViewportSize({width:393,height:873});await p.goto(origin+'/qa-player.html?phone');
  await p.locator('video').waitFor();await p.locator('video').evaluate(v=>v.pause());
  await p.getByRole('button',{name:'Playback settings',exact:true}).click();
  await p.getByRole('heading',{name:'Touch controls',exact:true}).waitFor();ok('Phone playback settings explain touch gestures instead of desktop keys');
  await p.setViewportSize({width:1280,height:720});await p.goto(origin+'/qa-live.html');
  const live=p.getByLabel('Live TV video player');await live.waitFor();
  await p.waitForFunction(()=>document.querySelector('.live-tv-video')?.readyState>=2);
  await live.evaluate(v=>v.play());await p.waitForFunction(()=>document.querySelector('.live-tv-video').currentTime>0.25);
  const expand=p.getByRole('button',{name:'Enter fullscreen'});await expand.click();
  await p.waitForFunction(()=>document.fullscreenElement instanceof HTMLVideoElement);
  assert.equal(await p.evaluate(()=>window.hasimioAndroidBack(true)),false); // Native video owns Back.
  await p.evaluate(()=>document.exitFullscreen());await waitFocus(p,'.live-tv-fullscreen');
  assert.equal(await p.evaluate(()=>!!window.liveFixtureError),false);
  ok('Live TV decodes a local HLS channel and restores the fullscreen button after native video exits');
 });
 await testPlatform(false,async(p,origin)=>{
  await p.goto(origin+'/');const button=p.getByRole('button',{name:/settings and profiles/i});await button.waitFor();await button.focus();
  if(withElectron&&process.platform==='win32'){
    // The real Discover app has enough native page content to scroll, even with local metadata.
    await p.locator('.poster-card:visible').first().waitFor();
    await p.waitForFunction(()=>document.scrollingElement.scrollHeight>innerHeight+100);
    const outer=()=>p.evaluate(()=>{const root=document.documentElement;
      return {viewport:innerWidth,client:root.clientWidth,width:root.getBoundingClientRect().width,gutter:getComputedStyle(root).scrollbarGutter,scrollbar:getComputedStyle(root).scrollbarWidth,scrollY:window.scrollY,extent:root.scrollHeight};});
    const edge=async mode=>{const box=await outer();console.log(mode+' geometry '+JSON.stringify(box));
      assert.equal(box.scrollbar,'none',mode+' still has a visible outer scrollbar');
      assert.equal(box.gutter,'auto',mode+' still reserves a gutter');
      assert.ok(Math.abs(box.client-box.viewport)<=1&&Math.abs(box.width-box.viewport)<=1,mode+' must use the full width');return box;};
    await edge('Discover');
    await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});
    await p.mouse.move(1100,650);
    await p.mouse.wheel(0,420);await p.waitForFunction(()=>window.scrollY>100);
    const wheel=(await edge('Discover after wheel')).scrollY;
    assert.ok(wheel>0);await p.mouse.wheel(0,-420);await p.waitForFunction(()=>window.scrollY===0);
    // Title dialog still owns its own scrolling, never the outer viewport.
    await p.locator('.poster-card:visible').first().click();const detail=p.locator('dialog.detail-dialog[open]');await detail.waitFor();
    const modal=await detail.evaluate(el=>({overflow:getComputedStyle(el).overflowY,outer:getComputedStyle(document.documentElement).overflowY,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,scrollbar:el.classList.contains('hasimio-overlay-scrollbar')||el.classList.contains('hasimio-native-scrollbar')}));
    assert.equal(modal.outer,'hidden');assert.equal(modal.overflow,'auto');assert.ok(modal.scrollbar);
    await edge('Title details');
    if(modal.scrollHeight>modal.clientHeight+10){await detail.hover();await p.mouse.wheel(0,300);await p.waitForFunction(()=>document.querySelector('dialog.detail-dialog').scrollTop>0);}
    await detail.locator('.close-dialog').click();await detail.waitFor({state:'hidden'});await edge('Discover after details');
    await p.locator('nav button[aria-label="Library"]:visible').first().click();
    await p.locator('nav button[aria-label="Library"][aria-current="page"]:visible').first().waitFor();
    await p.waitForFunction(()=>!document.querySelector('main[aria-busy="true"]'));
    await edge('Library');
    await p.locator('nav button[aria-label="Discover"]:visible').first().click();
    await p.locator('nav button[aria-label="Discover"][aria-current="page"]:visible').first().waitFor();
    await p.getByRole('button',{name:/settings and profiles/i}).focus();
    ok('Outer scrollbar is invisible without disabling Discover wheel scrolling or title-detail scrolling');
  }
  await p.keyboard.press('ArrowDown');await waitFocus(p,'[role=menuitem]:first-child');await p.keyboard.press('End');await waitFocus(p,'[role=menuitem]:last-of-type');
  await p.keyboard.press('ArrowDown');await waitFocus(p,'[role=menuitem]:first-child');await p.keyboard.press('Escape');await waitFocus(p,'.profile-menu-button');
  assert.equal(await button.getAttribute('aria-expanded'),'false');await p.keyboard.press('ArrowUp');await waitFocus(p,'[role=menuitem]:last-of-type');
  await p.keyboard.press('Tab');await p.waitForFunction(()=>!document.querySelector('.profile-menu.open'));
  if(withElectron&&process.platform==='win32'){await p.getByRole('button',{name:'Minimize window',exact:true}).waitFor();ok('Actual Windows Electron preload and title bar are active');}
  ok('Desktop profile menu opens, wraps, jumps to End and returns focus on Escape');
  await p.evaluate(()=>{const el=document.createElement('textarea');document.body.appendChild(el);el.focus();});
  await p.keyboard.type('a/b');assert.equal(await p.locator('textarea').last().inputValue(),'a/b');
  await button.focus();await p.keyboard.press('/');await waitFocus(p,'.search input');ok('Slash still opens Search, but no longer steals a slash typed in a text area');
  await p.goto(origin+'/qa-player.html');const mute=p.locator('.cinema-volume button');await mute.waitFor();await p.keyboard.press('Tab');await mute.focus();
  await p.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
  await p.locator('video').evaluate(v=>v.pause());
  // Match the document lock from DetailDialog and the native Windows titlebar.
  // Playback must release the page's reserved gutter without changing title-detail scrolling.
  if(withElectron&&process.platform==='win32'){
    await p.evaluate(()=>{document.documentElement.classList.add('hasimio-detail-open');document.body.classList.add('hasimio-desktop-chrome');});
    const geometry=()=>p.evaluate(()=>{const root=document.documentElement,player=document.querySelector('.cinema-player'),r=player.getBoundingClientRect();
      return {gutter:getComputedStyle(root).scrollbarGutter,rootWidth:root.getBoundingClientRect().width,viewport:innerWidth,right:r.right};});
    const check=async mode=>{const box=await geometry();
      console.log(mode+' geometry '+JSON.stringify(box));
      assert.equal(box.gutter,'auto',mode+' reserves a document scrollbar gutter');
      assert.ok(Math.abs(box.rootWidth-box.viewport)<=1&&Math.abs(box.right-box.viewport)<=1,mode+' must reach the right edge');};
    await check('Desktop player');
    await p.getByRole('button',{name:'Enter fullscreen'}).click();await p.waitForFunction(()=>!!document.fullscreenElement);
    await check('Fullscreen player');
    await p.evaluate(()=>document.exitFullscreen());
    const detailGutter=await p.evaluate(()=>{const d=document.querySelector('dialog');d.classList.remove('playback-dialog');
      const gutter=getComputedStyle(document.documentElement).scrollbarGutter;d.classList.add('playback-dialog');return gutter;});
    assert.equal(detailGutter,'auto','regular details should not restore the outer gutter');
    await mute.focus();ok('Desktop and fullscreen playback fill the viewport without stealing detail-view scrolling');
  }
  const previous=await mute.getAttribute('aria-label');await p.keyboard.press('Space');await p.waitForFunction(label=>document.querySelector('.cinema-volume button').getAttribute('aria-label')!==label,previous);
  assert.equal(await p.locator('video').evaluate(v=>v.paused),true);ok('Space activates the focused Mute button without toggling playback');
  if(withElectron){
    let scans=0,playing=false;
    const screen={id:'one',name:'Living room',model:'Chromecast'};
    await p.route('**/api/cast**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/cast/devices'){
        scans++;
        if(scans===1)return route.fulfill({json:{devices:[]}});
        await new Promise(resolve=>setTimeout(resolve,440));
        return route.fulfill({json:{devices:[screen,{id:'two',name:'Bedroom',model:'Android TV'}]}});
      }
      if(path==='/api/cast/start'){
        assert.equal(route.request().postDataJSON().deviceId,'one');
        await new Promise(resolve=>setTimeout(resolve,550));playing=true;
        return route.fulfill({json:{device:screen}});
      }
      if(path==='/api/cast/stop')playing=false;
      return route.fulfill({json:{available:true,active:playing,device:screen}});
    });
    await p.reload();await p.locator('video').evaluate(v=>v.pause());
    await p.getByRole('button',{name:'Cast to TV'}).click();
    await p.getByText('No Cast devices found').waitFor();
    await p.getByRole('button',{name:'Scan again'}).click();
    await p.getByText('Looking for Cast devices…').waitFor();
    await p.locator('.cinema-cast-device').first().waitFor();
    await p.getByRole('button',{name:/Living room/}).click();
    await p.locator('.cinema-cast-device[data-connecting]').waitFor();
    assert.equal(await p.locator('.cinema-cast-device .spin').count(),1);
    await p.locator('.cinema-casting').getByText('Casting to Living room').waitFor();
    await p.getByRole('button',{name:'Stop casting to Living room'}).click();
    await p.getByRole('button',{name:'Cast to TV'}).waitFor();
    ok('Cast handles an empty scan, retries, identifies the connecting screen and stops playback');
  }
 });
 if(withElectron)await testPlatform(false,async(p,origin)=>{
   await p.goto(origin+'/');await p.locator('.poster-card:visible').first().waitFor();
   await p.waitForFunction(()=>document.scrollingElement.scrollHeight>innerHeight+100);
   assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).scrollbarWidth),'none');
   await p.evaluate(()=>{window.scrollTo(0,0);const main=document.querySelector('main');main.tabIndex=-1;main.focus({preventScroll:true});});
   await p.keyboard.press('PageDown');await p.waitForFunction(()=>window.scrollY>100);
   await p.keyboard.press('PageUp');await p.waitForFunction(()=>window.scrollY===0);
   ok('Headless Chromium verifies PageDown and PageUp still scroll the same app with its outer rail hidden');
 },false);
} catch(e){pendingError=e;}finally{
 await browser.close();
 const target=await realpath(temp),parent=await realpath(tmpdir());
 if(path.dirname(target)===parent&&path.basename(target).startsWith('hasimio-controls-'))await rm(target,{recursive:true,force:true,maxRetries:3,retryDelay:120});
}
if(pendingError)throw pendingError;
console.log(tested.length+' offline control flows passed');
