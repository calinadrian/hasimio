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
const dir=await mkdtemp(path.resolve('.cache/nav-alignment-qa-'));
console.log('Captures: '+dir);
let server,electron,origin;
const cases=baseline?[{name:'Crimson-1440x900',width:1440,height:900,settings:{interfaceTheme:'crimson'}}]:[
 {name:'Crimson-1440x900',width:1440,height:900,settings:{interfaceTheme:'crimson'}},
 {name:'Cinema-1280x720',width:1280,height:720,settings:{interfaceTheme:'classic',appearance:'cinema'}},
 {name:'OLED-1920x1080',width:1920,height:1080,settings:{interfaceTheme:'classic',appearance:'oled'}},
 {name:'Compact-window-960x640',width:960,height:640,settings:{interfaceTheme:'crimson'}},
 {name:'Custom-light-1366x768',width:1366,height:768,settings:{interfaceTheme:'crimson',interfacePalette:{accent:'#ffeafa',background:'#fafafa',text:'#151515',surface:'#e9e9e9',hover:'#bdadbe'}}},
];
try{
 server=await createServer({configFile:false,plugins:[react(),{name:'offline-nav-fixture',configureServer(vite){vite.middlewares.use((req,res,next)=>{
  if(req.url==='/seed.html'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta charset="utf-8"><title>Offline QA</title>');return;}
  if(req.url?.startsWith('/api/')){res.writeHead(200,{'Content-Type':'application/json'}).end('{}');return;}
  next();
 })}}],cacheDir:path.join(dir,'vite'),optimizeDeps:{entries:['index.html']},logLevel:'error',clearScreen:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[root,await realpath('node_modules')]}}});
 await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
 const runner=path.join(dir,'main.cjs');
 await writeFile(runner,'const {app,BrowserWindow,session,ipcMain}=require("electron");app.commandLine.appendSwitch("mute-audio");app.setPath("userData",'+JSON.stringify(path.join(dir,'profile'))+');app.whenReady().then(()=>{ipcMain.handle("hasimio:update-state",()=>({status:"idle",current:"1.0.7"}));ipcMain.handle("hasimio:window-state",()=>({maximized:false,fullscreen:false}));session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('+JSON.stringify(origin+'/')+')&&!d.url.startsWith("data:")&&!d.url.startsWith("blob:")&&!d.url.startsWith("about:")}));global.win=new BrowserWindow({width:1440,height:900,show:false,backgroundColor:"#141414",webPreferences:{backgroundThrottling:false,preload:'+JSON.stringify(path.join(root,'electron/preload.cjs'))+',sandbox:true,contextIsolation:true}});global.win.webContents.setAudioMuted(true);global.win.loadURL('+JSON.stringify(origin+'/seed.html')+');});');
 electron=await _electron.launch({executablePath:require('electron'),args:[runner]});
 const page=await electron.firstWindow();page.setDefaultTimeout(20000);await page.emulateMedia({reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 const inspect=()=>page.evaluate(()=>{const b=s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};return {toggle:b('.desktop-rail .rail-toggle'),header:b('.desktop-rail .rail-brand'),rail:b('.desktop-rail'),brand:b('.desktop-rail .rail-brand a'),logo:b('.desktop-rail .brand-mark'),brandVisibility:getComputedStyle(document.querySelector('.rail-brand a')).visibility,wordmarkVisibility:getComputedStyle(document.querySelector('.rail-brand a>span')).visibility,collapseLabel:document.querySelector('.rail-toggle span').textContent,collapseTitle:document.querySelector('.rail-toggle').title,ext:b('.desktop-rail [aria-label=Extensions]'),brandTabIndex:document.querySelector('.rail-brand a').tabIndex,avatar:b('.desktop-rail .profile-avatar'),icons:[...document.querySelectorAll('.desktop-rail .nav-item>svg')].map(e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}),mainX:document.querySelector('.desktop-layout>main').getBoundingClientRect().x,nav:b('.desktop-rail .top-nav'),discover:b('.desktop-rail [aria-label=Discover]'),profile:b('.desktop-rail .profile-menu'),expanded:document.querySelector('.rail-toggle').getAttribute('aria-expanded'),focus:document.activeElement?.classList.contains('rail-toggle'),focusVisible:document.querySelector('.rail-toggle').matches(':focus-visible'),outline:getComputedStyle(document.querySelector('.rail-toggle')).outlineStyle,navItems:[...document.querySelectorAll('.desktop-rail .nav-item')].map(e=>e.classList.contains('rail-toggle')?'Collapse/Expand':e.getAttribute('aria-label')),navY:[...document.querySelectorAll('.desktop-rail .nav-item')].map(e=>e.getBoundingClientRect().y),h:innerHeight,w:innerWidth}});
 const capture=async(name)=>{const rect={x:0,y:0,width:300,height:await page.evaluate(()=>innerHeight)};const b64=await electron.evaluate(async({BrowserWindow},rect)=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(rect)).toPNG().toString('base64'),rect);assert(b64.length>100);await writeFile(path.join(dir,name+'.png'),Buffer.from(b64,'base64'))};
 for(const c of cases){
  await electron.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(size.width,size.height),{width:c.width,height:c.height});
  await page.goto(origin+'/seed.html');await page.evaluate(settings=>{localStorage.clear();localStorage.setItem('hasimio:settings',JSON.stringify({...settings,muted:true}));localStorage.setItem('hasimio:collapse-navigation','false')},c.settings);
  await page.goto(origin+'/');const button=page.getByRole('button',{name:'Collapse navigation'});await button.waitFor();await page.waitForTimeout(150);
  const a=await inspect();await capture(c.name+'-expanded');await button.click();await page.getByRole('button',{name:'Expand navigation'}).waitFor();await page.waitForTimeout(150);
  const b=await inspect();await capture(c.name+'-collapsed');
  console.log(c.name+' expanded '+JSON.stringify(a)+' collapsed '+JSON.stringify(b)+' shift '+(b.toggle.y-a.toggle.y));
  assert.equal(a.expanded,'true');assert.equal(b.expanded,'false');assert.deepEqual(a.navItems,b.navItems);assert.equal(b.navItems.length,9);assert.equal(b.navItems[6],'Collapse/Expand');assert.equal(b.navItems[7],'Extensions');
  if(baseline){assert(Math.abs(a.toggle.y-b.toggle.y)>3,'Reproduce visible vertical misalignment');continue;}
  const same=(x,y,label)=>assert(Math.abs(x-y)<.6,label+': '+x+' vs '+y);
  same(a.toggle.x,b.toggle.x,'toggle x');same(a.toggle.y,b.toggle.y,'toggle y');same(a.toggle.h,b.toggle.h,'toggle height');same(a.header.h,b.header.h,'header height');same(a.nav.y,b.nav.y,'nav viewport top');same(a.profile.bottom,b.profile.bottom,'profile bottom');same(a.avatar.x,b.avatar.x,'avatar x');same(a.avatar.y,b.avatar.y,'avatar y');
  for(let i=0;i<9;i++){same(a.icons[i][0],b.icons[i][0],a.navItems[i]+' x');same(a.icons[i][1],b.icons[i][1],a.navItems[i]+' y');same(b.icons[i][0],b.logo.x+b.logo.w/2,'single icon column');}
  assert.equal(b.brandVisibility,'visible');assert.equal(a.brandVisibility,'visible');assert.equal(b.wordmarkVisibility,'hidden');assert.equal(a.wordmarkVisibility,'visible');assert.equal(b.brandTabIndex,0);assert(a.brand.right<=a.rail.right&&b.brand.right<=b.rail.right,'logo home fits both rails');same(a.logo.x,b.logo.x,'logo x');same(a.logo.y,b.logo.y,'logo y');assert.equal(a.collapseLabel,'Collapse');assert.equal(a.collapseTitle,'Collapse');assert.equal(b.collapseTitle,'Expand');assert(b.ext.y-b.toggle.bottom>=0&&b.ext.y-b.toggle.bottom<=5,'Collapse immediately above Extensions');assert(b.discover.y-b.brand.bottom>=8&&b.discover.y-b.brand.bottom<=16,'10px gap under brand: '+JSON.stringify(b));same(b.rail.w,b.mainX,'compact rail and content aligned');
  await page.mouse.move(350,0);await page.keyboard.press('Tab');await page.getByRole('button',{name:'Expand navigation'}).focus();const focus=await inspect();assert(focus.focus&&focus.focusVisible&&focus.outline==='solid','keyboard focus visible');await page.keyboard.press('Enter');await page.getByRole('button',{name:'Collapse navigation'}).waitFor();const again=await inspect();same(again.toggle.y,a.toggle.y,'keyboard restore y');assert(again.focus,'same control retains focus');
  await page.getByRole('button',{name:'Collapse navigation'}).click();await page.reload();await page.getByRole('button',{name:'Expand navigation'}).waitFor();const persisted=await inspect();same(b.toggle.y,persisted.toggle.y,'collapsed setting persisted');
  await page.getByRole('button',{name:'Library',exact:true}).click();await page.locator('.library-workspace').waitFor();const library=await inspect();same(b.toggle.y,library.toggle.y,'Library toggle y');await page.getByRole('link',{name:'Hasimio home'}).click();await page.locator('.desktop-rail [aria-label=Discover][aria-current=page]').waitFor();await page.getByRole('button',{name:'Library',exact:true}).click();await page.locator('.library-workspace').waitFor();await page.getByRole('button',{name:'Expand navigation'}).click();await page.getByRole('button',{name:'Collapse navigation'}).waitFor();const libExpanded=await inspect();same(a.toggle.y,libExpanded.toggle.y,'Library expanded y');
  await page.emulateMedia({reducedMotion:'no-preference'});
  const animation=await page.evaluate(async()=>{
    const coords=()=>{const r=document.querySelector('.desktop-rail').getBoundingClientRect(),m=document.querySelector('.desktop-layout>main').getBoundingClientRect();const centers=[...document.querySelectorAll('.desktop-rail .brand-mark,.desktop-rail .nav-item>svg,.desktop-rail .profile-avatar')].map(e=>{const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]});return {width:r.width,main:m.x,centers}};
    const before=coords(),frames=[];document.querySelector('.rail-toggle').click();await Promise.resolve();coords();const animations=document.getAnimations().filter(a=>['width','margin-left'].includes(a.transitionProperty));const debug={visibility:document.visibilityState,duration:getComputedStyle(document.querySelector('.desktop-rail')).transitionDuration,animations:animations.map(a=>[a.transitionProperty,a.effect.getTiming().duration])};console.log(debug);for(const a of animations)a.pause();for(let t=0;t<=200;t+=20){for(const a of animations)a.currentTime=t;frames.push(coords());}for(const a of animations)a.finish();return {before,frames,debug};
  });
  const {before,frames}=animation;console.log('Animation '+JSON.stringify(animation.debug));assert.equal(animation.debug.animations.length,2,'two CSS transitions');assert(frames.length>4,'animation frame sample');assert(frames.some(f=>f.width>78.5&&f.width<before.width-.5),'width transitioned progressively');for(const frame of frames){same(frame.width,frame.main,'rail and main synchronized');for(let i=0;i<frame.centers.length;i++){same(frame.centers[i][0],before.centers[i][0],'animation x');same(frame.centers[i][1],before.centers[i][1],'animation y');}}
  same(frames.at(-1).width,78,'final compact width');await page.emulateMedia({reducedMotion:'reduce'});
  console.log('PASS '+c.name+': same y across pointer and keyboard toggles, same header and nav viewport, brand fits, preference persists, library and focus intact.');
 }
 assert.deepEqual(errors,[]);
}finally{await electron?.close();await server?.close();}
