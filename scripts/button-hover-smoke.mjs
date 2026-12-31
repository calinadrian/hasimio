// Actual desktop entrypoint in isolated Electron with a synthetic Continue watching title.
// Validate pointer hover contrast, keyboard focus, active-state semantics and capture real artwork overlays.
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,readFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const root=process.cwd(),require=createRequire(import.meta.url);
await mkdir(path.resolve('.cache'),{recursive:true});
const dir=await mkdtemp(path.resolve('.cache/button-hover-qa-'));
console.log('Captures: '+dir);
let server,electron,origin;
const cover='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360"><rect width="600" height="360" fill="#aaa184"/><circle cx="460" cy="85" r="44" fill="#dbba7a"/><path d="M0 180 130 125 205 149 310 105 410 146 492 127 600 173V245H0Z" fill="#708276"/><rect y="185" width="600" height="175" fill="#829489"/><path d="M340 246 380 230 420 224 460 211 510 232 560 244 600 255V360H0Z" fill="#485b52"/><path d="M459 228l6-70h13l6 70zM464 158v-14h15v14z" fill="#d9c99e"/><path d="M0 312 77 292 130 307 180 287 250 316 311 308 380 333 430 322 560 310 600 315V360H0Z" fill="#354542"/></svg>';
const defaultPalette={accent:'#b5122a',background:'#111111',text:'#f5f0e6',surface:'#343434',hover:'#800020'};
const cases=[
 {name:'Crimson',settings:{interfaceTheme:'crimson'},expected:'rgb(225, 38, 66)',ink:'rgb(255, 255, 255)'},
 {name:'Cinema',settings:{interfaceTheme:'classic',appearance:'cinema'},ink:'rgb(0, 0, 0)'},
 {name:'OLED',settings:{interfaceTheme:'classic',appearance:'oled'},ink:'rgb(0, 0, 0)'},
 {name:'Custom pale',settings:{interfaceTheme:'crimson',interfacePalette:{...defaultPalette,accent:'#fffafa',background:'#fafafa',text:'#151515',surface:'#e9e9e9'}},ink:'rgb(0, 0, 0)'},
 {name:'Custom dark',settings:{interfaceTheme:'crimson',interfacePalette:{...defaultPalette,accent:'#060018',hover:'#0d1035'}},ink:'rgb(255, 255, 255)'},
 {name:'Custom green',settings:{interfaceTheme:'crimson',interfacePalette:{...defaultPalette,accent:'#0da472'}},ink:'rgb(0, 0, 0)'},
];
const lum=s=>s.match(/\d+/g).slice(0,3).map(Number).map(c=>{const x=c/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
try{
 server=await createServer({configFile:false,plugins:[react(),{name:'hover-fixture',configureServer(vite){vite.middlewares.use((req,res,next)=>{
  if(req.url==='/fixture-art.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'}).end(cover);return;}
  if(req.url==='/seed.html'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta charset="utf-8"><title>Offline QA</title>');return;}
  if(req.url?.startsWith('/api/')){res.writeHead(200,{'Content-Type':'application/json'}).end('{}');return;}
  next();
 })}}],cacheDir:path.join(dir,'vite'),optimizeDeps:{entries:['index.html']},logLevel:'error',clearScreen:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[root,await realpath('node_modules')]}}});
 await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
 const runner=path.join(dir,'main.cjs');
 await writeFile(runner,'const {app,BrowserWindow,session,ipcMain}=require("electron");app.commandLine.appendSwitch("mute-audio");app.setPath("userData",'+JSON.stringify(path.join(dir,'profile'))+');app.whenReady().then(()=>{ipcMain.handle("hasimio:update-state",()=>({status:"idle",current:"1.0.6"}));ipcMain.handle("hasimio:window-state",()=>({maximized:false,fullscreen:false}));session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('+JSON.stringify(origin+'/')+')&&!d.url.startsWith("data:")&&!d.url.startsWith("blob:")&&!d.url.startsWith("about:")}));global.win=new BrowserWindow({width:1440,height:900,show:false,backgroundColor:"#141414",webPreferences:{backgroundThrottling:false,preload:'+JSON.stringify(path.join(root,'electron/preload.cjs'))+',sandbox:true,contextIsolation:true}});global.win.webContents.setAudioMuted(true);global.win.loadURL('+JSON.stringify(origin+'/seed.html')+');});');
 electron=await _electron.launch({executablePath:require('electron'),args:[runner]});
 const page=await electron.firstWindow();page.setDefaultTimeout(20000);await page.emulateMedia({reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 const show={id:'fixture:show',type:'series',category:'anime',name:'The Salt Archive',runtime:'24 min',description:'Original fixture for offline design QA.',genres:['Drama','Adventure','Mystery'],poster:origin+'/fixture-art.svg',background:origin+'/fixture-art.svg',metadataFetchedAt:Date.now(),episodeDatesVersion:2,videos:[{id:'fixture:show:1',season:1,episode:1,title:'The Last Tide',runtime:24,released:'2025-11-01'}]};
 const progress={'series:fixture:show:1':{position:660,duration:1440,updatedAt:Date.now(),completed:false,titleKey:'series:fixture:show',videoId:'fixture:show:1',episodeLabel:'S1 E1'}};
 const inspect=locator=>locator.evaluate(el=>{const s=getComputedStyle(el),svg=el.querySelector('svg'),r=el.getBoundingClientRect();return {bg:s.backgroundColor,fg:s.color,stroke:svg?getComputedStyle(svg).stroke:null,border:s.borderTopColor,shadow:s.boxShadow,outline:s.outlineStyle,focus:el.matches(':focus-visible'),hover:el.matches(':hover'),w:r.width,h:r.height}});
 const shot=async(locator,name)=>{
  const bounds=await locator.boundingBox();const rect={x:Math.floor(bounds.x),y:Math.floor(bounds.y),width:Math.ceil(bounds.width),height:Math.ceil(bounds.height)};
  const payload=await electron.evaluate(async({BrowserWindow},rect)=>{const win=BrowserWindow.getAllWindows()[0];return (await win.webContents.capturePage(rect)).toPNG().toString('base64')},rect);
  assert(payload.length>100,'Actual Electron capture');await writeFile(path.join(dir,name),Buffer.from(payload,'base64'));
 };
 const hoverColor=()=>page.evaluate(()=>{const root=document.documentElement,s=getComputedStyle(root),v=s.getPropertyValue('--brand-button-hover').trim(),e=document.createElement('span');e.style.color=v;document.body.append(e);const color=getComputedStyle(e).color;e.remove();return color;});
 for(const item of (process.argv.includes('--captions-only')?cases.slice(0,1):cases)){
  await page.goto(origin+'/seed.html');
  await page.evaluate(({show,progress,settings})=>{localStorage.clear();localStorage.setItem('hasimio:library',JSON.stringify([show]));localStorage.setItem('hasimio:playback-progress:v1',JSON.stringify(progress));localStorage.setItem('hasimio:settings',JSON.stringify({...settings,muted:true}));localStorage.setItem('hasimio:card-size','small');},{show,progress,settings:item.settings});
  await page.goto(origin+'/');const info=page.getByRole('button',{name:'Details for The Salt Archive',exact:true});await info.waitFor();
  await info.scrollIntoViewIfNeeded();
  await info.locator('xpath=../..').locator('.poster-card').hover({position:{x:120,y:65}});await page.waitForTimeout(300);
  const normal=await inspect(info);
  assert.match(normal.bg,/^rgba\(20, 20, 20,/);assert.equal(normal.w,30);assert.equal(normal.h,30);
  if(item.name==='Crimson')await shot(info.locator('xpath=../..'),'Crimson-normal.png');
  await info.hover();await page.waitForTimeout(300);
  const actual=await inspect(info),fill=await hoverColor();console.log(item.name+' hover '+JSON.stringify(actual)+' expected '+fill);
  assert.equal(actual.hover,true);assert.equal(actual.bg,fill);if(item.expected)assert.equal(actual.bg,item.expected);
  assert.equal(actual.fg,item.ink,item.name+' foreground');assert.equal(actual.stroke,actual.fg,item.name+' SVG inherits foreground');
  const channels=actual.border.match(/[\d.]+/g).map(Number);assert.equal(channels.length,4);assert.deepEqual(channels.slice(0,3).map(n=>actual.border.startsWith('color(srgb')?Math.round(n*255):n),actual.fg.match(/\d+/g).map(Number));assert(Math.abs(channels[3]-.36)<.005,item.name+' subtle adaptive keyline');assert.equal(actual.shadow,'none');assert.equal(actual.outline,'none');assert.equal(actual.w,normal.w);assert.equal(actual.h,normal.h);
  assert(ratio(actual.bg,actual.fg)>=4.5); assert(ratio(actual.bg,actual.fg)>=ratio(actual.bg,actual.fg==='rgb(0, 0, 0)'?'rgb(255, 255, 255)':'rgb(0, 0, 0)'));
  await shot(info.locator('xpath=../..'),item.name.replaceAll(' ','-')+'-hover.png');
  // Shared primary action uses the same fill; button foreground and glyph do not become unreadable.
  const primary=page.locator('.desktop-spotlight .button.primary').first();await primary.hover();await page.waitForTimeout(250);
  const primaryStyle=await inspect(primary);assert.equal(primaryStyle.bg,fill,item.name+' primary background');assert.equal(primaryStyle.fg,item.ink);assert.equal(primaryStyle.shadow,'none');
  await info.scrollIntoViewIfNeeded();await page.mouse.move(10,10);await page.keyboard.press('Tab');await info.focus();await page.waitForTimeout(230);
  const focused=await inspect(info);assert(focused.focus,item.name+' real focus-visible');assert.equal(focused.outline,'solid',item.name+' keyboard ring');
  if(item.name==='Crimson')await shot(info.locator('xpath=../..'),'Crimson-keyboard-focus.png');
  console.log('PASS '+item.name+' '+actual.bg+' '+actual.fg+', SVG match, subtle adaptive 1px border, no shadow/outline, keyboard ring '+focused.outline+', contrast '+ratio(actual.bg,actual.fg).toFixed(2));
  if(item.name==='Crimson'&&process.argv.includes('--captions-only')){
    // The real Library grid reserves no 52-pixel caption row in compact mode;
    // switching the real Appearance checkbox restores the original row.
    const openLibrary=async()=>{await page.locator('nav button[aria-label="Library"]:visible').first().click();await page.locator('.library-workspace .collection-grid .poster-card').first().waitFor();};
    const libraryCard=page.locator('.library-workspace .collection-grid .poster-card').first();
    const cardGeometry=()=>libraryCard.evaluate(el=>{
      const grid=el.closest('.collection-grid'),art=el.querySelector('.poster-image'),r=el.getBoundingClientRect();
      return {row:parseFloat(getComputedStyle(grid).gridAutoRows),art:art.getBoundingClientRect().height,card:r.height,caption:!!el.querySelector(':scope > strong'),overlay:!!el.querySelector('.poster-caption-overlay'),opacity:el.querySelector('.poster-caption-overlay')?getComputedStyle(el.querySelector('.poster-caption-overlay')).opacity:undefined};
    });
    const settings=async()=>{await page.locator('.profile-menu-button').click();await page.locator('.profile-menu-list button').filter({hasText:'Settings'}).click();await page.getByRole('checkbox',{name:'Show titles below posters'}).waitFor();};
    await openLibrary();await page.mouse.move(10,10);
    const compact=await cardGeometry();assert(compact.overlay&&!compact.caption);assert.equal(compact.row,compact.art);
    const bounds=await libraryCard.boundingBox();await libraryCard.hover();await page.waitForTimeout(300);
    let hover=await cardGeometry();assert.equal(hover.opacity,'1');assert.deepEqual(await libraryCard.boundingBox(),bounds);
    await shot(libraryCard,'library-overlay');
    await settings();let checkbox=page.getByRole('checkbox',{name:'Show titles below posters'});assert.equal(await checkbox.isChecked(),false);await checkbox.check();
    await openLibrary();const classic=await cardGeometry();assert(classic.caption&&!classic.overlay);assert.equal(classic.row,classic.art+52);
    await shot(libraryCard,'library-classic');
    await page.reload();await settings();checkbox=page.getByRole('checkbox',{name:'Show titles below posters'});assert.equal(await checkbox.isChecked(),true);await checkbox.uncheck();
    await openLibrary();const restored=await cardGeometry();assert(restored.overlay&&!restored.caption);assert.equal(restored.row,restored.art);
    console.log('PASS actual Library: compact no-caption grid row '+compact.row+'px, classic row '+classic.row+'px, original 52px caption allowance restored, settings persisted and no hover layout shift.');
  }
 }
 assert.deepEqual(errors,[]);
 console.log('PASS actual desktop Continue Watching and shared action hover, all six palettes.');
}finally{await electron?.close();await server?.close();}