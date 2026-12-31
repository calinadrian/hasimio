// Renderer acceptance check for the shared browsing-page design language.
// The fixture uses a disposable profile, local synthetic metadata, no real playback.
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,writeFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
await mkdir('.cache',{recursive:true});
const folder=await mkdtemp(path.resolve('.cache/page-consistency-qa-'));
let origin;
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360"><rect width="100%" height="100%" fill="#556a67"/><circle cx="460" cy="85" r="44" fill="#dbba7a"/><path d="M0 180 130 125 205 149 310 105 410 146 492 127 600 173V360H0Z" fill="#283a32"/></svg>';
const metadata=()=>({id:'fixture:show',type:'series',category:'anime',name:'The Salt Archive',runtime:'24 min',description:'Original fixture for offline design QA.',genres:['Drama','Adventure','Mystery'],poster:origin+'/fixture-art.svg',background:origin+'/fixture-art.svg',metadataFetchedAt:Date.now(),episodeDatesVersion:2,videos:Array.from({length:12},(_,i)=>({id:'fixture:show:2:'+(i+1),season:2,episode:i+1,title:'Archive episode '+(i+1),runtime:24,released:new Date(Date.now()+(i-4)*86400000).toISOString()}))});
const channels=Array.from({length:78},(_,i)=>({id:'qa-channel-'+i,name:'Fixture Channel '+(i+1),provider:'IPTV-org',group:i%2?'Documentary':'News',servers:[{id:'one',name:'Local fixture',supported:true}]}));
const fixture={name:'page-consistency-fixtures',configureServer(server){server.middlewares.use((req,res,next)=>{
 const u=new URL(req.url,'http://fixture');
 if(u.pathname==='/fixture-art.svg'){res.setHeader('content-type','image/svg+xml');res.end(svg);return;}
 const send=o=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(o));};
 if(u.pathname==='/fixture-addon/manifest.json'){send({id:'offline.fixture',name:'Offline fixture',version:'1.0.0',resources:['catalog','meta'],types:['series','anime'],catalogs:[{type:'series',id:'local',name:'Fixture titles'}]});return;}
 if(u.pathname.startsWith('/fixture-addon/')){send(u.pathname.includes('/meta/')?{meta:metadata()}:{metas:[metadata()]});return;}
 if(u.pathname==='/api/live-tv/iptv-org/channels'){send({channels});return;}
 if(u.pathname.startsWith('/api/')){send({});return;}next();
});}};
const vite=await createServer({configFile:false,cacheDir:'.cache/vite-page-consistency-qa',optimizeDeps:{entries:['index.html']},plugins:[react(),fixture],server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[process.cwd(),await realpath('node_modules')]}}});
await vite.listen();origin=vite.resolvedUrls.local[0].replace(/\/$/,'');
async function run({origin,folder,show}){
 const {app,BrowserWindow,session}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
 app.setPath('userData',path.join(folder,'profile'));app.disableHardwareAcceleration();await app.whenReady();
 const win=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{backgroundThrottling:false,offscreen:true}});
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(d,cb)=>cb({cancel:!d.url.startsWith(origin+'/')}));
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),js=s=>win.webContents.executeJavaScript(s,true);
 const wait=async s=>{for(let i=0;i<180;i++){if(await js(s))return;await sleep(50);}throw Error('Timed out: '+s)};
 const click=async selector=>{await wait('!!document.querySelector('+JSON.stringify(selector)+')');await js('document.querySelector('+JSON.stringify(selector)+').click()');await sleep(300)};
 const style=async(selector,k)=>js('getComputedStyle(document.querySelector('+JSON.stringify(selector)+'))['+JSON.stringify(k)+']');
 const shot=async n=>{await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await sleep(180);const pending=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("Offscreen paint timed out")),5000);win.webContents.once("paint",(_e,_dirty,frame)=>{clearTimeout(timeout);resolve(frame)})});win.webContents.invalidate();await fs.writeFile(path.join(folder,n),(await pending).toPNG())};
 const nav=async(name,mobile)=>{if(mobile){if(['Discover','Library','Live TV'].includes(name))await click('.android-tabs [aria-label="'+name+'"]');else{await click('.android-tabs [aria-label="More"]');await click('.android-more-links [aria-label="'+name+'"]');}}else if(name==='Settings'){await click('.profile-menu-button');await js('[...document.querySelectorAll(".profile-menu-list button")].find(b=>b.textContent.includes("Settings")).click()');await sleep(180);}else await click('.top-nav .nav-item[aria-label="'+name+'"]');await sleep(250)};
 const fit=async(selector,width)=>{await wait('!!document.querySelector('+JSON.stringify(selector)+')');assert(await js('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');return document.documentElement.scrollWidth<=innerWidth+2&&e.scrollWidth<=e.clientWidth+3})()'),'horizontal fit '+selector+' at '+width)};
 const withFocus=async(selector)=>{const dbg=win.webContents.debugger;dbg.attach('1.3');try{await dbg.sendCommand('DOM.enable');await dbg.sendCommand('CSS.enable');const {root}=await dbg.sendCommand('DOM.getDocument');const {nodeId}=await dbg.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector});assert(nodeId);await dbg.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['focus-visible']});return {outline:await style(selector,'outlineStyle'),width:await style(selector,'outlineWidth'),visible:true}}finally{dbg.detach()}};
 const pointer=async(selector)=>{await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"center"})');await sleep(120);const p=await js('(()=>{let r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');win.webContents.sendInputEvent({type:'mouseMove',...p});await sleep(330)};
 try{
  await win.loadURL(origin+'/favicon.png');
  const progress={};for(let i=0;i<3;i++){const id=show.videos[i].id;progress['series:'+id]={position:i<2?1440:660,duration:1440,updatedAt:Date.now()+i,completed:i<2,titleKey:'series:'+show.id,videoId:id,episodeLabel:'S2 E'+(i+1),manual:i<2};}
  const fixture={'hasimio:library':[show],'hasimio:addons':[{'manifest':{id:'offline.fixture',name:'Offline fixture',version:'1.0.0',resources:['catalog','meta'],types:['series'],catalogs:[{type:'series',id:'local',name:'Fixture titles'}]},url:origin+'/fixture-addon/manifest.json',enabled:true}],'hasimio:playback-progress:v1':progress,'hasimio:settings':{interfaceTheme:'classic',appearance:'cinema',preferredQuality:'1080p'}};
  await js('localStorage.clear();for(const [k,v] of Object.entries('+JSON.stringify(fixture)+'))localStorage.setItem(k,JSON.stringify(v))');await win.loadURL(origin);await wait('!!document.querySelector(".top-nav")');
  for(const [w,h] of [[1440,900],[1056,708],[390,844]]){
   const mobile=w<761;win.setContentSize(w,h);await sleep(250);
   for(const [name,selector] of [['Settings','.app-settings'],['Calendar','.watch-calendar'],['Progress','.progress-page'],['Achievements','.achievements-page'],['Live TV','.live-tv-page'],['Discover','.page-content']]){
    await nav(name,mobile);await fit(selector,w);
    if(name==='Settings'){assert.equal(await style('.settings-card','borderTopLeftRadius'),'12px');await click('.personal-summary');await fit('#personal-panel',w);await js('document.querySelector(".custom-appearance").scrollIntoView({block:"center"})');await shot('settings-custom-'+w+'.png');await click('.personal-summary');await js('window.scrollTo(0,0)');}
    if(name==='Calendar'){await wait('!!document.querySelector(".cal-grid")');const b=await js('document.querySelector(".cal-day.cal-selected").dataset.calendarDay');await js('document.querySelector(".cal-day.cal-selected").focus();document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true,cancelable:true}))');await sleep(180);assert.notEqual(await js('document.activeElement.dataset.calendarDay'),b);assert.equal(await style('.cal-tracked-list','overflowY'),'visible');if(w<=1150)assert.equal(await style('.cal-agenda-list','overflowY'),'visible');await js('window.scrollTo(0,0)');}
    if(name==='Progress'){await wait('!!document.querySelector(".progress-hero")');assert.equal(await style('.progress-hero','borderTopLeftRadius'),'16px');}
    if(name==='Achievements'){await wait('!!document.querySelector(".ach-hero")');assert.equal(await style('.ach-hero','borderTopLeftRadius'),'16px');const button=await js('!!document.querySelector(".ach-segmented button:not([aria-pressed=true])")');if(button){await click('.ach-segmented button:not([aria-pressed=true])');assert.equal(await style('.ach-segmented button[aria-pressed=true]','borderTopLeftRadius'),'8px');await wait('getComputedStyle(document.querySelector(".ach-segmented button[aria-pressed=true]")).backgroundColor==="rgb(66, 70, 75)"');assert.equal(await style('.ach-segmented button[aria-pressed=true]','backgroundColor'),'rgb(66, 70, 75)');}}
    if(name==='Live TV'){await wait('document.querySelectorAll(".live-tv-channel-select").length>=60');assert.equal(await style('.live-tv-browser','borderTopLeftRadius'),'12px');assert.equal(await style('.live-tv-channel-list','overflowY'),w<=850?'visible':'auto');await click('.live-tv-channel-select:not([aria-pressed=true])');assert.equal(await js('document.querySelectorAll(".live-tv-channel-select[aria-pressed=true]").length'),1);const starred=await js('document.querySelector(".live-tv-row-star").getAttribute("aria-pressed")');await click('.live-tv-row-star');assert.notEqual(await js('document.querySelector(".live-tv-row-star").getAttribute("aria-pressed")'),starred);}
    await shot(name.replace(' ','-').toLowerCase()+'-'+w+'.png');
   }
  }
  win.setContentSize(1056,708);await sleep(250);await nav('Settings',false);await click('.personal-summary');
  const change=async(role,v)=>js('(()=>{let el=document.getElementById("hex-'+role+'");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,"'+v+'");el.dispatchEvent(new Event("input",{bubbles:true}))})()');
  await change('selection','#ebc456');await change('hover','#385493');await click('.personal-actions .button.primary');await nav('Live TV',false);await wait('!!document.querySelector(".live-tv-channel-list li.is-selected")');
  assert.equal(await style('.live-tv-channel-list li.is-selected','backgroundColor'),'rgb(235, 196, 86)');await pointer('.live-tv-channel-list li:not(.is-selected)');assert.equal(await style('.live-tv-channel-list li:not(.is-selected)','backgroundColor'),'rgb(56, 84, 147)');
  await nav('Progress',false);await wait('!!document.querySelector(".progress-categories [aria-pressed=true]")');assert.equal(await js('getComputedStyle(document.querySelector(".progress-categories [aria-pressed=true]"),"::after").backgroundColor'),'rgb(235, 196, 86)');
  const focus=await withFocus('.progress-categories button');assert(focus.visible&&focus.outline==='solid'&&parseFloat(focus.width)>=2,'Keyboard focus not visible: '+JSON.stringify(focus));
  await nav('Settings',false);await click('.personal-summary');await click('.personal-actions .button.secondary');await click('.personal-actions .button.primary');assert.equal(await js('document.documentElement.hasAttribute("data-custom-selection")'),false);
  await click('.theme-choice.oled');await nav('Calendar',false);assert.equal(await js('document.documentElement.dataset.appearance'),'oled');await shot('calendar-oled.png');
  console.log('PASS all six browsing pages at desktop / compact / mobile, scroll ownership, selected & hover states, keyboard calendar/focus, LiveTV favorites, custom color + reset and OLED. Screenshots:',folder);app.exit(0);
 }catch(e){console.error(e);console.error(await js('document.body.innerText.slice(0,1200)').catch(()=>''));app.exit(1)}
}
const runner=path.join(folder,'electron.cjs');await writeFile(runner,'('+run.toString()+')('+JSON.stringify({origin,folder,show:metadata()})+')');
try{const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=spawn(require('electron'),[runner],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.pipe(process.stdout);child.stderr.pipe(process.stderr);const timeout=setTimeout(()=>child.kill(),160000);const [code]=await once(child,'exit');clearTimeout(timeout);assert.equal(code,0,'Page design-system smoke failed')}finally{await vite.close()}
