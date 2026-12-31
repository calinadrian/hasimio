// Exercise the real isolated Hasimio entry point, plus a no-playback Cinema
// renderer fixture. All media/metadata/API requests are synthetic, local only.
import {reviewColors} from './color-editor-qa.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,writeFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const require=createRequire(import.meta.url);
await mkdir('.cache',{recursive:true});
const folder=await mkdtemp(path.resolve('.cache/approved-source-layout-qa-'));
let origin;
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360"><rect width="600" height="360" fill="#b5bca4"/><circle cx="460" cy="85" r="44" fill="#dbba7a"/><path d="M0 180 130 125 205 149 310 105 410 146 492 127 600 173V245H0Z" fill="#708276"/><rect y="185" width="600" height="175" fill="#829489"/><path d="M340 246 380 230 420 224 460 211 510 232 560 244 490 249 405 248Z" fill="#485b52"/><path d="M459 228l6-70h13l6 70zM464 158v-14h15v14z" fill="#d9c99e"/><path d="M0 312 77 292 130 307 180 287 250 316 311 308 380 333 430 322 490 333 540 310 600 315V360H0Z" fill="#354542"/></svg>';
const names=['The Last Tide Table','Letters from Low Water','A Light Beyond the Shoals','The Ferryman’s Almanac','A Map Made of Salt','Where the Breakwater Ends','The Windward Passage','Quiet Harbor','The Storm Ledger','The New Chart','A Light Returns','The Last Crossing'];
const videos=names.map((title,i)=>({id:'fixture:show:2:'+(i+1),season:2,episode:i+1,title,runtime:24,released:i===11?'2099-01-01':'2025-11-'+String(i+1).padStart(2,'0')}));
const fixtureShow=()=>({id:'fixture:show',type:'series',category:'anime',name:'The Salt Archive',runtime:'24 min',description:'Original fixture for offline design QA.',genres:['Drama','Adventure','Mystery'],poster:origin+'/fixture-art.svg',background:origin+'/fixture-art.svg',metadataFetchedAt:Date.now(),episodeDatesVersion:2,videos:[...videos,...Array.from({length:5},(_,i)=>({id:'fixture:show:1:'+(i+1),season:1,episode:i+1,title:'Previous season '+(i+1),runtime:24,released:'2024-01-'+String(i+1).padStart(2,'0')}))]});
const sourceNames=['Meridian','Harbor','Atlas International Archive with an unusually long provider name','Northstar','Kite','Direct stream','Meridian','Harbor','Atlas','Meridian','Harbor','Northstar'];
const fixtureStreams=sourceNames.map((provider,i)=>({provider,name:provider+' '+(i===11?'4K':i>=9?'720p':'1080p'),quality:i===11?'4K':i>=9?'720p':'1080p',title:'Fixture.S02E03.'+(i===11?'2160p':i>=9?'720p':'1080p')+'.WEB-DL.'+(i%2===0?'HEVC':'AVC'),codec:i%2===0?'HEVC':'AVC',filename:'Fixture.S02E03.'+(i===11?'2160p':i>=9?'720p':'1080p')+'.WEB-DL.'+i+'.mkv',...(i===5?{url:'https://example.invalid/fixture.mp4'}:{infoHash:String(i+1).padStart(40,'0'),seeders:[384,227,143,86,39,0,16,0,8,121,52,16][i]}),sizeBytes:[1454,1843,921,2662,742,1300,1720,811,785,648,505,4451][i]*1048576}));
// Challenge every compact row and quality tab with varied, synthetic local data.
fixtureStreams[1].alsoFrom=['Meridian','Coastal Cinema Archive','Longer Provider Name'];
fixtureStreams[2].codec='Unusually long codec name with multiple extensions and metadata';
fixtureStreams[2].title+='.'+'long-release-metadata.'.repeat(12);
fixtureStreams.push(...['2K','SD','Other'].map((quality,i)=>({name:'Offline '+quality,provider:'Offline '+quality,quality,title:'Fixture '+quality,url:'https://example.invalid/fixture-'+i+'.mp4'})));
// Match user-reported two-digit counts without adding any real network sources.
for(const [quality,count] of [['1080p',3],['720p',10]])for(let i=0;i<count;i++)fixtureStreams.push({name:'Offline archive '+quality+' '+i,provider:'Offline archive '+i,quality,title:'Fixture '+quality+' '+i,infoHash:String(quality==='1080p'?100+i:200+i).padStart(40,'0'),seeders:0,sizeBytes:9999*1048576});
// One-, two- and three-digit source counts in the same actual toolbar.
for(let i=0;i<100;i++)fixtureStreams.push({name:'Offline 4K archive '+i,provider:'Offline 4K archive '+i,quality:'4K',title:'Fixture 4K '+i,infoHash:String(300+i).padStart(40,'0'),seeders:0,sizeBytes:9999*1048576});
let fiveQualities=false;
const playerFixture=String.raw`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import '@fontsource-variable/manrope';import '@fontsource-variable/dm-sans';import '/src/styles.css';import '/src/shell.css';import Player from '/src/Player.tsx';import '/src/appearance.css';import '/src/controls.css';import '/src/custom-appearance.css';
import '/src/interface-palette.css';import '/src/playback-palette.css';import {applyInterfaceTheme} from '/src/interface-palette';import {playerSettings} from '/src/preferences';
const names=['The Last Tide Table','Letters from Low Water','A Light Beyond the Shoals','The Ferryman’s Almanac','A Map Made of Salt','Where the Breakwater Ends','The Windward Passage','Quiet Harbor','The Storm Ledger','The New Chart','A Light Returns','The Last Crossing'];
const eps=[...Array.from({length:5},(_,i)=>({id:'fixture:show:1:'+(i+1),season:1,seasonLabel:'Season 1',number:i+1,label:'S1 · E'+(i+1),title:'Previous season '+(i+1),durationLabel:'24 min',watched:true})),...names.map((title,i)=>({id:'fixture:show:2:'+(i+1),season:2,seasonLabel:'Season 2',number:i+1,label:'S2 · E'+(i+1),title,durationLabel:'24 min',watched:i<2,upcoming:i===11}))];
function Fixture(){const [selected,setSelected]=useState(eps[7].id);return <dialog className="detail-dialog playback-dialog" ref={n=>{if(n&&!n.open)n.showModal()}}><Player title="The Salt Archive" loading="Offline visual fixture" stream={{}} videoId={selected} episodeLabel={eps.find(v=>v.id===selected).label} episodeTitle={eps.find(v=>v.id===selected).title} episodes={eps} onSelectEpisode={setSelected} onClose={()=>{}}/></dialog>}
applyInterfaceTheme(playerSettings());createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const server=await createServer({configFile:false,cacheDir:'.cache/vite-cinema-surface-smoke',optimizeDeps:{entries:['index.html']},plugins:[react(),{name:'approved-offline-source-fixture',configureServer(server){
 server.middlewares.use((req,res,next)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/__approved_player'){void server.transformIndexHtml(req.url,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__approved_player.jsx"></script>').then(html=>{res.setHeader('content-type','text/html');res.end(html)});return;}
  if(u.pathname==='/fixture-art.svg'){res.setHeader('content-type','image/svg+xml');res.end(svg);return;}
  if(u.pathname==='/fixture-five-qualities'){fiveQualities=true;res.setHeader('content-type','application/json');res.end('{}');return;}
  if(u.pathname.startsWith('/fixture-addon/')){res.setHeader('content-type','application/json');if(u.pathname.includes('/stream/'))res.end(JSON.stringify({streams:fiveQualities?fixtureStreams.filter(s=>s.quality!=='2K'):fixtureStreams}));else if(u.pathname.includes('/meta/'))res.end(JSON.stringify({meta:fixtureShow()}));else res.end(JSON.stringify({metas:[]}));return;}
  if(u.pathname==='/api/streaming/health'){res.setHeader('content-type','application/json');res.end(JSON.stringify({available:true,apiVersion:1,engineVersion:'0.1.126'}));return;}
  if(u.pathname==='/api/torrent-inspections'){res.setHeader('content-type','application/json');let body='';req.on('data',v=>body+=v);req.on('end',()=>{let x={};try{x=JSON.parse(body)}catch{};if(x.infoHash===fixtureStreams[3].infoHash){res.statusCode=404;res.end(JSON.stringify({error:'Track information not yet available. '+('A very long diagnostic label from the offline fixture. ').repeat(8)}));return;}const sourceIndex=fixtureStreams.findIndex(v=>v.infoHash===x.infoHash),audioCodes=sourceIndex===1?['jpn','eng','ron','spa','por','deu']:sourceIndex===2?['jpn','eng']:['jpn'],subtitleCodes=sourceIndex===1?['eng','ron','spa','por','fra','deu','ita','nld','dan','swe','nor','fin','pol','tur','ara','heb','zho','kor','jpn','vie']:sourceIndex===2?['eng','ron']:['eng'];res.end(JSON.stringify({fileIndex:0,audioTracks:audioCodes.map((language,index)=>({index,language,codec:'AAC',default:index===0})),subtitleTracks:subtitleCodes.map((language,index)=>({index:index+audioCodes.length,language,codec:'SRT',default:false}))}));});return;}
  if(u.pathname.startsWith('/api/')){res.setHeader('content-type','application/json');res.end('{}');return;}
  next();
 });
},resolveId(id){if(id==='/__approved_player.jsx')return id;},load(id){if(id==='/__approved_player.jsx')return playerFixture;}}],server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[process.cwd(),await realpath('node_modules')]}}});
await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
const addon={url:origin+'/fixture-addon/manifest.json',enabled:true,manifest:{id:'fixture',name:'Offline fixture',version:'1',resources:['meta','stream'],types:['series'],idPrefixes:['fixture:'],catalogs:[]}};
async function run({origin,folder,show,addon}){
 const {app,BrowserWindow,session}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
 app.setPath('userData',path.join(folder,'profile'));app.disableHardwareAcceleration();await app.whenReady();
 const win=new BrowserWindow({show:false,width:1440,height:900,webPreferences:{backgroundThrottling:false,offscreen:true}});
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,callback)=>callback({cancel:!details.url.startsWith(origin+'/')}));
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),js=async s=>{try{return await win.webContents.executeJavaScript(s,true)}catch(e){console.error('Failed renderer expression:',s);throw e}};
 const wait=async s=>{for(let i=0;i<200;i++){if(await js(s))return;await sleep(50);}throw Error('Timed out: '+s)};
 const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+').click()');await sleep(130)};
 const byText=async(selector,value)=>{await js('[...document.querySelectorAll('+JSON.stringify(selector)+')].find(x=>x.textContent.includes('+JSON.stringify(value)+')).click()');await sleep(130)};
 const style=async(selector,key)=>js('getComputedStyle(document.querySelector('+JSON.stringify(selector)+'))['+JSON.stringify(key)+']');
 const shot=async n=>{await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await sleep(220);const image=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("Offscreen paint timed out")),5000);win.webContents.once("paint",(_e,_dirty,frame)=>{clearTimeout(timeout);resolve(frame)});win.webContents.invalidate()});await fs.writeFile(path.join(folder,n),image.toPNG());};
 const key=async k=>{await js('document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:'+JSON.stringify(k)+',bubbles:true,cancelable:true}))');await sleep(80)};
 const measurements=()=>js('(()=>{const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};return {tabs:[...document.querySelectorAll(".source-quality-group button")].map(b=>{const r=rect(b),l=rect(b.querySelector(".source-quality-label")),c=rect(b.querySelector("small")),k=rect(b.querySelector(".source-quality-mark"));return {...r,offset:Math.abs(r.x+r.w/2-l.x-l.w/2),countOffset:Math.abs(r.x+r.w/2-c.x-c.w/2),line1:l.y-r.y,line2:c.y-r.y,stackGap:c.y-l.y-l.h,markGap:l.x-k.x-k.w}}),rows:[...document.querySelectorAll(".source-sheet-row-main")].map(rect)}})()');
 const equalGeometry=async(count=6)=>{const m=await measurements();const layout=await js('(()=>{const toolbar=document.querySelector(".source-sheet-toolbar"),group=toolbar.querySelector(".source-quality-group"),sort=toolbar.querySelector(".source-sort-field .media-choice-trigger"),q=group.querySelector("button").getBoundingClientRect(),g=group.getBoundingClientRect(),s=sort.getBoundingClientRect();return {labels:toolbar.querySelectorAll(".source-field-label").length,text:toolbar.innerText,group:group.getAttribute("aria-label"),sort:sort.getAttribute("aria-label"),sameRow:s.left>=g.right,centerDelta:Math.abs(q.top+q.height/2-s.top-s.height/2),heightDelta:Math.abs(q.height-s.height),stackGap:s.top-g.bottom,viewport:window.innerWidth}})()');assert.equal(layout.labels,0,"No residual label boxes");assert(!layout.text.split(String.fromCharCode(10)).some(v=>["Quality","Sort by"].includes(v.trim())),"No visible redundant labels");assert.equal(layout.group,"Quality");assert.match(layout.sort,/^Sort sources: /);assert(layout.heightDelta<1,"Matched quality and sort control heights: "+JSON.stringify(layout));if(layout.viewport>=900){assert(layout.sameRow&&layout.centerDelta<1,"Desktop center-aligned quality buttons and sort dropdown: "+JSON.stringify(layout));}else if(!layout.sameRow){assert(layout.stackGap>=5,"Spaced mobile controls: "+JSON.stringify(layout));}assert.equal(m.tabs.length,count);assert(m.tabs.every(t=>Math.abs(t.w-m.tabs[0].w)<1&&Math.abs(t.h-m.tabs[0].h)<1&&t.offset<1&&t.countOffset<1&&t.stackGap>=0&&t.markGap>=0&&Math.abs(t.line1-m.tabs[0].line1)<1&&Math.abs(t.line2-m.tabs[0].line2)<1),'Equal quality geometry: names above centered counts, independent check: '+JSON.stringify(m.tabs));assert(m.tabs.slice(1).every((t,i)=>Math.abs(t.y-m.tabs[i].y)>1||t.x-(m.tabs[i].x+m.tabs[i].w)>=5.5),'Visible separation between adjacent quality tabs');assert(m.rows.every(r=>Math.abs(r.h-m.rows[0].h)<1),'Equal row content heights: '+JSON.stringify(m.rows));return m};
 const pointer=async(selector,index=0)=>{const pos=await js('(()=>{const r=document.querySelectorAll('+JSON.stringify(selector)+')['+index+'].getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');win.webContents.sendInputEvent({type:'mouseMove',x:pos.x,y:pos.y});await sleep(330)};
 const checkInset=async(palette,qualityCount=6)=>{
   const m=await equalGeometry(qualityCount),base='rgb(226, 180, 100)',hover='rgb(50, 42, 38)',selectedHover=base,focus='rgb(42, 39, 44)';
   const selector='.source-quality-group button';
   await pointer('.source-compact-copy');
   assert.equal(await style('.source-quality-group','backgroundColor'),'rgba(0, 0, 0, 0)');
   assert.equal(await style('.source-quality-group','borderTopColor'),'rgba(0, 0, 0, 0)');
   const tabs=await js('[...document.querySelectorAll(".source-quality-group button")].map(b=>({selected:b.getAttribute("aria-pressed")==="true",color:getComputedStyle(b).backgroundColor,border:getComputedStyle(b).borderLeftWidth}))');
   assert(tabs.every(t=>t.border==='0px'&&t.color===(t.selected?base:'rgba(0, 0, 0, 0)')),'Selected quality fill and clear inactive options: '+JSON.stringify(tabs));
   assert.match(await js('[...document.querySelectorAll(".source-quality-group button")].find(b=>b.querySelector(".source-quality-label").textContent==="4K").querySelector("small").textContent'),/^101$/);
   const active=tabs.findIndex(t=>t.selected),inactive=active+1<tabs.length?active+1:active-1;
   await pointer(selector,inactive);
   const preview=await js('(()=>{const b=document.querySelectorAll(".source-quality-group button")['+inactive+'];const s=getComputedStyle(b);return [s.color,s.backgroundColor,s.boxShadow]})()');
   assert.equal(preview[0],'rgb(255, 246, 232)');assert.equal(preview[1],'rgb(112, 83, 50)');
   assert.notEqual(preview[1],base);
   assert.equal(preview[2],'none');
   assert.equal(await style('.source-quality-group button[aria-pressed=true]','backgroundColor'),base);
   await shot('sources-'+palette+'-adjacent-quality-hover-'+qualityCount+'.png');
   await pointer(selector,active);assert.equal(await style('.source-quality-group button[aria-pressed=true]','backgroundColor'),selectedHover);
   await pointer('.source-compact-copy');
   assert.deepEqual((await equalGeometry(qualityCount)).tabs,m.tabs);
   // The hovered row highlights its Play action; neighbors and selected quality stay unchanged.
   await pointer('.source-sheet-row',1);
   const rowHover=await js('(()=>{const all=[...document.querySelectorAll(".source-sheet-row")];return {hovered:all.findIndex(r=>r.matches(":hover")),backgrounds:all.slice(0,3).map(r=>getComputedStyle(r).backgroundColor),strokes:all.slice(0,3).map(r=>getComputedStyle(r).borderBottomColor),actions:all.slice(0,3).map(r=>getComputedStyle(r.querySelector(".source-sheet-play")).backgroundColor)}})()');
   assert.equal(rowHover.hovered,1);assert.deepEqual(rowHover.backgrounds,['rgba(0, 0, 0, 0)',hover,'rgba(0, 0, 0, 0)']);assert.notEqual(base,hover);assert.equal(await style('.source-quality-group button[aria-pressed=true]','backgroundColor'),base);assert.equal(rowHover.strokes[0],rowHover.strokes[1]);assert.equal(rowHover.strokes[0],rowHover.strokes[2]);assert.notEqual(rowHover.actions[0],rowHover.actions[1]);assert.equal(rowHover.actions[0],rowHover.actions[2]);
   await shot('sources-'+palette+'-hover-'+qualityCount+'.png');
   await pointer('.source-sheet-row',2);
   assert.equal(await js('[...document.querySelectorAll(".source-sheet-row")].findIndex(x=>x.matches(":hover"))'),2);assert.equal(await js('getComputedStyle(document.querySelectorAll(".source-sheet-row")[1]).backgroundColor'),'rgba(0, 0, 0, 0)');assert.equal(await js('getComputedStyle(document.querySelectorAll(".source-sheet-row")[1]).borderBottomColor'),rowHover.strokes[0]);
   await pointer('.source-compact-copy');
   // Actual keyboard modality and focus outline are separate from the pressed state.
   await js('document.querySelector(".source-quality-group button[aria-pressed=true]").focus()');
   await key('ArrowRight');assert(await js('document.activeElement.matches(".source-quality-group button")'));assert.equal(await js('document.activeElement.getAttribute("aria-pressed")'),'false');
   // The app is intentionally offscreen (never steals the user's active window).
   // Use DevTools' focus-visible emulation to render the native keyboard-only style.
   win.webContents.debugger.attach('1.3');
   try{
     await win.webContents.debugger.sendCommand('DOM.enable');await win.webContents.debugger.sendCommand('CSS.enable');
     const {root}=await win.webContents.debugger.sendCommand('DOM.getDocument');
     const {nodeIds}=await win.webContents.debugger.sendCommand('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'.source-quality-group button'});const focusedIndex=await js('[...document.querySelectorAll(".source-quality-group button")].indexOf(document.activeElement)');const nodeId=nodeIds[focusedIndex];
     assert(nodeId);
     await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['focus-visible']});
     assert.equal(await js('getComputedStyle(document.activeElement).outlineStyle'),'solid');
     assert.equal(await js('getComputedStyle(document.activeElement).outlineWidth'),'2px');
     await shot('sources-'+palette+'-keyboard-'+qualityCount+'.png');
     await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});
     await js('document.querySelector(".source-sheet-row .source-sheet-play").focus()');
     const {nodeId:playId}=await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'.source-sheet-row .source-sheet-play'});
     await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:playId,forcedPseudoClasses:['focus-visible']});
     await sleep(220);assert.equal(await style('.source-sheet-row','backgroundColor'),focus);
     assert.equal(await style('.source-sheet-row .source-sheet-play','outlineWidth'),'2px');
     await shot('sources-'+palette+'-keyboard-row-'+qualityCount+'.png');
     await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:playId,forcedPseudoClasses:[]});
   }finally{win.webContents.debugger.detach();}
   await js('document.activeElement.blur()');
   console.log(palette,qualityCount,'choices: accented selection, unboxed inactive cells, distinct adjacent row hover, keyboard focus checked');
 };
 const countVisible=()=>js('(()=>{const v=document.querySelector(".source-sheet-dialog").getBoundingClientRect();return [...document.querySelectorAll(".source-sheet-row")].filter(row=>{const r=row.getBoundingClientRect();return r.top>=v.top+40&&r.bottom<=v.bottom+1}).length})()');
 const openLibrary=async()=>{await wait('!!document.querySelector(\'.nav-item[aria-label="Library"]\')');await click('.nav-item[aria-label="Library"]');await wait('[...document.querySelectorAll(".poster-card")].some(e=>e.textContent.includes("The Salt Archive"))');await js('[...document.querySelectorAll(".poster-card")].filter(e=>e.textContent.includes("The Salt Archive")).at(-1).click()');await wait('!!document.querySelector(".sources-toggle")')};
 const checkDetail=async(palette)=>{
   await wait('!document.querySelector(".detail-actions .button.primary").disabled');await pointer('.detail-title h2');await sleep(250);
   const main='rgb(226, 180, 100)';
   const mainInk='rgb(0, 0, 0)';
   assert(await js('document.documentElement.classList.contains("hasimio-detail-open")'));
   assert.equal(await js('document.querySelector(".detail-dialog").dataset.sourcePalette'),palette);
   assert.equal(await style('.detail-actions .button.primary','backgroundColor'),main);
   assert.equal(await style('.detail-actions .button.primary','color'),mainInk);
   assert.equal(await style('.detail-actions .button.primary','backgroundImage'),'none');
   assert.equal(await style('.detail-actions .button.primary','borderRadius'),'8px');
   assert.equal(await style('.detail-actions .button.secondary','borderTopColor'),'rgba(0, 0, 0, 0)');
   assert.notEqual(await style('.detail-actions .button.secondary','backgroundColor'),main);
   assert.equal(await style('.detail-actions .button.secondary','borderRadius'),'8px');
   assert.equal(await style('.close-dialog','borderRadius'),'50%');
   assert.equal(await style('.detail-dialog','scrollbarGutter'),'auto');assert.equal(await style('.detail-dialog','scrollbarWidth'),'none');
   assert.equal(await js('getComputedStyle(document.documentElement).overflowY'),'hidden');
   assert(await js('document.querySelector(".detail-dialog").scrollWidth<=document.querySelector(".detail-dialog").clientWidth'));
 };
 const checkEpisodeControls=async(palette)=>{
   win.setContentSize(1056,708);await sleep(250);
   await js('document.querySelector(".episode-toolbar").scrollIntoView({block:"start"});document.querySelector(".detail-dialog").scrollTop-=80');await sleep(1050);
   const shapes=await js('[...document.querySelectorAll(".dialog-bar .close-dialog,.dialog-bar .detail-browse button,.episode-watch-check,.episode-watch-toggle:not(:disabled)")].map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,radius:getComputedStyle(e).borderRadius}})');
   assert(shapes.length>5&&shapes.every(x=>Math.abs(x.w-x.h)<1&&x.radius==="50%"),"Round equal-dimension icon controls: "+JSON.stringify(shapes));
   for(const selector of ['.episode-manage-trigger','.episode-season-trigger']){
     assert.equal(await style(selector,'borderRadius'),'8px');assert.equal(await style(selector,'borderTopWidth'),'1px');
     assert.equal(await style(selector,'borderTopColor'),'rgba(0, 0, 0, 0)');assert.notEqual(await style(selector,'backgroundColor'),'rgba(0, 0, 0, 0)');
     assert.equal(await style(selector,'color'),'rgb(255, 246, 232)');
   }
   await pointer('.episode-toolbar h3');await shot('consistent-'+palette+'-episode-controls-1056.png');
   await click('.episode-season-trigger');await wait('!!document.querySelector(".episode-season-popup")');
   assert.equal(await style('.episode-season-option[aria-checked=true]','backgroundColor'),'rgb(226, 180, 100)');await shot('consistent-'+palette+'-season-menu-1056.png');
   await key('Escape');await click('.episode-manage-trigger');await wait('!!document.querySelector(".episode-watch-popup")');await shot('consistent-'+palette+'-manage-menu-1056.png');await key('Escape');
   const selector='.episode-rows>li:not(.is-current) .episode-watch-toggle[aria-pressed=false]';const label=await js('document.querySelector('+JSON.stringify(selector)+').getAttribute("aria-label")');await click(selector);
   await wait('[...document.querySelectorAll(".episode-watch-toggle[aria-pressed=true]")].some(e=>e.getAttribute("aria-label")==='+JSON.stringify(label.replace(' as watched',' as unwatched'))+')');
   await js('[...document.querySelectorAll(".episode-watch-toggle[aria-pressed=true]")].find(e=>e.getAttribute("aria-label")==='+JSON.stringify(label.replace(' as watched',' as unwatched'))+').click()');
   await wait('[...document.querySelectorAll(".episode-watch-toggle[aria-pressed=false]")].some(e=>e.getAttribute("aria-label")==='+JSON.stringify(label)+')');
   await js('document.querySelector(".detail-dialog").scrollTop=0');win.setContentSize(1265,720);await sleep(250);await pointer('.detail-title h2');await wait('!document.querySelector(".toast")');
 };
 const checkSourceControls=async(palette)=>{
   await wait('!document.querySelector(".source-compact-play").disabled');await pointer('.source-compact-copy');await sleep(250);
   const main='rgb(226, 180, 100)';
   const mainInk='rgb(0, 0, 0)';
   assert.equal(await style('.source-compact-play','backgroundColor'),main);
   assert.equal(await style('.source-compact-play','color'),mainInk);
   assert.equal(await style('.source-compact-play','backgroundImage'),'none');
   assert.equal(await style('.source-compact-play','borderRadius'),'8px');
   assert.equal(await style('.source-sheet-play','borderTopColor'),'rgba(0, 0, 0, 0)');
   assert.equal(await style('.source-sheet-play','borderRadius'),'8px');
   assert.equal(await style('.source-refresh','borderTopColor'),'rgba(0, 0, 0, 0)');
   assert.equal(await style('.source-refresh','borderRadius'),'8px');
   assert.equal(await style('.close-dialog','borderRadius'),'50%');
   assert(await js('document.querySelector(".source-title-back").getBoundingClientRect().height<=44'));
   assert(await js('document.documentElement.classList.contains("hasimio-detail-open")'));
   assert.equal(await js('getComputedStyle(document.documentElement).overflowY'),'hidden');
 };
 const openSources=async()=>{await click('.sources-toggle');await wait('!!document.querySelector(".source-sheet-dialog .source-sheet")');await wait('document.querySelectorAll(".source-sheet-row").length===12');await wait('document.querySelectorAll(".source-verified").length>=5 && !!document.querySelector(".source-track-extra")')};
 const openSettings=async()=>{await click('.profile-menu-button');await wait('!!document.querySelector(".profile-menu-list")');await byText('.profile-menu-list button','Settings');await wait('!!document.querySelector(".playback-palette-field select")')};
 const checkScroll=async selector=>{const s=JSON.stringify(selector);await js('document.querySelector('+s+').scrollTop=0');await sleep(1100);const n=await js('document.querySelector('+s+').clientWidth');await js('document.querySelector('+s+').scrollTop=120');await wait('document.querySelector('+s+').classList.contains("hasimio-scrollbar-reveal")');assert.equal(await js('document.querySelector('+s+').clientWidth'),n);await sleep(1150);assert.equal(await js('document.querySelector('+s+').classList.contains("hasimio-scrollbar-reveal")'),false);assert.equal(await js('document.querySelector('+s+').clientWidth'),n)};

 const checkSourceGutter=async(name,{drag=false,accessibility=false}={})=>{
   const geo=()=>js('(()=>{const d=document.querySelector(".source-sheet-dialog"),p=d.querySelector(".source-sheet"),row=p.querySelector(".source-sheet-row"),bar=d.querySelector(".dialog-bar"),close=d.querySelector(".close-dialog"),rail=d.querySelector(".hasimio-overlay-rail"),thumb=rail.firstElementChild,r=d.getBoundingClientRect(),s=p.getBoundingClientRect(),c=getComputedStyle(d),b0=parseFloat(c.borderLeftWidth)||0,b1=parseFloat(c.borderRightWidth)||0,gutter=Math.max(0,Math.round(d.offsetWidth-d.clientWidth-b0-b1));const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};return {client:d.clientWidth,width:s.width,row:row.getBoundingClientRect().width,left:s.left-r.left-b0,right:r.right-b1-s.right,gutter,barGap:r.right-b1-bar.getBoundingClientRect().right,closeGap:rail.getBoundingClientRect().left-close.getBoundingClientRect().right,reveal:d.classList.contains("hasimio-scrollbar-reveal"),opacity:Number(getComputedStyle(thumb).opacity),scroll:d.scrollTop,max:d.scrollHeight-d.clientHeight,rect:rect(d),rail:rect(rail),thumb:rect(thumb),value:Number(rail.getAttribute("aria-valuenow")),aria:rail.getAttribute("aria-controls"),id:d.id}})()');
   const stable=(a,b)=>{assert.equal(b.client,a.client);assert(Math.abs(a.width-b.width)<.5&&Math.abs(a.row-b.row)<.5,"Content must not jump: "+JSON.stringify({a,b}));assert(Math.abs(b.left-b.right)<1.5,"Source panel has equal natural side padding: "+JSON.stringify(b));assert.equal(b.gutter,0,"Real overlay must reserve zero pixels");assert(Math.abs(b.barGap)<1,"Header separator spans full width");assert(b.closeGap>=2,"Close control clear of the overlay");assert(Math.abs(a.rail.top-b.rail.top)<1,"Rail stays stationary while content scrolls");};
   await js('document.activeElement?.blur();document.querySelector(".source-sheet-dialog").scrollTop=0');await pointer('.source-compact-copy');await sleep(1150);
   const idle=await geo();assert.equal(idle.reveal,false);assert.equal(idle.opacity,0);assert(idle.max>120,"Fixture must scroll");assert.equal(idle.aria,idle.id);stable(idle,idle);await shot('scroll-'+name+'-idle.png');
   await js('document.querySelector(".source-sheet-dialog").scrollTop=125');await wait('document.querySelector(".source-sheet-dialog").classList.contains("hasimio-scrollbar-reveal")');await sleep(200);
   const active=await geo();stable(idle,active);assert.equal(active.opacity,1);assert(active.thumb.top>idle.thumb.top);await shot('scroll-'+name+'-active.png');await sleep(1150);
   const faded=await geo();stable(idle,faded);assert.equal(faded.reveal,false);assert.equal(faded.opacity,0);await shot('scroll-'+name+'-faded.png');
   if(drag){
     await js('document.querySelector(".source-sheet-dialog").scrollTop=0');await sleep(150);
     const g=await geo(),x=Math.round((g.thumb.left+g.thumb.right)/2),y=Math.round(g.thumb.top+Math.min(30,g.thumb.height*.5));
     win.webContents.sendInputEvent({type:'mouseMove',x,y});await sleep(200);assert.equal((await geo()).opacity,1);
     assert.equal(await js('document.elementFromPoint('+x+','+y+').className'),'hasimio-overlay-rail');
     win.webContents.sendInputEvent({type:'mouseDown',x,y,button:'left',clickCount:1});win.webContents.sendInputEvent({type:'mouseMove',x,y:y+75,modifiers:['leftButtonDown']});win.webContents.sendInputEvent({type:'mouseUp',x,y:y+75,button:'left',clickCount:1});await sleep(200);
     const dragged=await geo();assert(dragged.scroll>0,"Overlay thumb should drag native scrolling");stable(idle,dragged);
     await js('document.querySelector(".hasimio-overlay-rail").focus({preventScroll:true})');await key('Home');assert.equal((await geo()).scroll,0);await key('End');const end=await geo();assert(Math.abs(end.max-end.scroll)<1.5);assert.equal(end.value,100);await key('PageUp');assert((await geo()).scroll<end.scroll);
   }
   await js('document.activeElement?.blur();document.querySelector(".source-sheet-dialog").scrollTop=0');await pointer('.source-compact-copy');
   const x=Math.round((idle.rect.left+idle.rect.right)/2),y=Math.round(idle.rect.top+idle.rect.height*.4);
   win.webContents.sendInputEvent({type:'mouseWheel',x,y,deltaX:0,deltaY:-140,canScroll:true});await sleep(250);
   const wheeled=await geo();assert(wheeled.scroll>0,"Native wheel scroll must remain usable");stable(idle,wheeled);
   await js('(()=>{const d=document.querySelector(".source-sheet-dialog"),last=[...d.querySelectorAll(".source-sheet-row")].at(-1);last.querySelector(".source-sheet-play").focus({preventScroll:true});last.scrollIntoView({block:"end"});})()');
   assert(await js('(()=>{const d=document.querySelector(".source-sheet-dialog"),r=d.getBoundingClientRect(),last=[...d.querySelectorAll(".source-sheet-row")].at(-1).getBoundingClientRect();return last.top>r.top+30&&last.bottom<=r.bottom+1&&document.activeElement.matches(".source-sheet-play")})()'),"Last row and action reachable by focus");
   await js('document.querySelector(".source-sheet-dialog").scrollTop=document.querySelector(".source-sheet-dialog").scrollHeight');await sleep(80);
   const bottom=await geo();assert(Math.abs(bottom.max-bottom.scroll)<1.5,"Full native scroll range is reachable");stable(idle,bottom);
   if(accessibility){
     win.webContents.debugger.attach('1.3');
     try{
       await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
       await pointer('.source-compact-copy');await sleep(1100);assert.equal((await geo()).opacity,1,"Reduced-motion users see a static overlay thumb");
       await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});await sleep(300);
       assert.equal((await geo()).opacity,1,"Forced colors keep the overlay visible");
       await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[]});await sleep(200);
     }finally{win.webContents.debugger.detach();}
   }
   await js('document.activeElement?.blur();document.querySelector(".source-sheet-dialog").scrollTop=0');await pointer('.source-compact-copy');await sleep(1100);
   console.log(name,'zero-width overlay gutter;',idle.left,'px equal side padding; header spans full width; wheel and full range reachable');
 };

 try{
  await win.loadURL(origin+'/favicon.png');
  const progress={};for(let i=0;i<3;i++){const video=show.videos[i],id=video.id;progress['series:'+id]={position:i<2?1440:660,duration:1440,updatedAt:Date.now()+i,completed:i<2,titleKey:'series:'+show.id,videoId:id,episodeLabel:'S2 · E'+(i+1),manual:i<2};}
  const fixtureData={'hasimio:library':[show],'hasimio:addons':[addon],'hasimio:playback-progress:v1':progress,'hasimio:settings':{interfaceTheme:'classic',appearance:'cinema',preferredQuality:'1080p'}};
  await js('localStorage.clear();for(const [k,v] of Object.entries('+JSON.stringify(fixtureData)+'))localStorage.setItem(k,JSON.stringify(v))');
  if(process.env.HASIMIO_COLORS_QA==='1'){await reviewColors({origin,win,js,wait,click,byText,style,shot,pointer,openSettings,openLibrary,openSources,sleep,assert});return app.exit(0);}
  await win.loadURL(origin);await openLibrary();
  win.setContentSize(1265,720);await sleep(300);await js('document.querySelector(".detail-dialog").scrollTop=0');await sleep(950);await checkDetail('graphite');await shot('consistent-graphite-title-1265.png');await checkEpisodeControls('graphite');
  assert(await js('!!document.querySelector(".episode-redesign")'),'approved title details preserved');
  await js('document.querySelector(".sources-toggle").scrollIntoView({block:"center"})');const titleScrollBefore=await js('document.querySelector(".detail-dialog").scrollTop');
  await openSources();
  assert.equal(await js('document.querySelector(".source-sheet-dialog").dataset.sourcePalette'),'graphite');
  assert.equal(await js('document.querySelector(".source-compact-copy h2").textContent'),'A Light Beyond the Shoals');
  assert.match(await js('document.querySelector(".source-compact-copy p").textContent'),/13 min left/);
  assert.equal(await js('!!document.querySelector(".episode-redesign")'),false);assert(await js('document.documentElement.classList.contains("hasimio-detail-open")'));
  assert.equal(await style('.source-sheet','backgroundColor'),'rgb(32, 30, 35)');await checkSourceControls('graphite');assert.equal(await style('.source-seeders:not(.source-neutral)','color'),'rgb(194, 187, 177)');
  assert.equal(await js('getComputedStyle(document.querySelector(".source-sheet-dialog")).backgroundColor'),'rgb(20, 19, 22)');
  win.setContentSize(1265,720);await js('document.querySelector(".source-sheet-dialog").scrollTop=0');await sleep(1250);
  const geometry=await equalGeometry();const rows=await countVisible();console.log('Fully visible sources at 1265×720:',rows);assert(rows>=3,'Three complete rows visible');await shot('sources-graphite-1265.png');await checkSourceGutter('1265',{drag:true,accessibility:true});await checkInset('graphite');
  await click('.source-sort-field .media-choice-trigger');assert.equal(await js('document.activeElement.dataset.mediaChoice'),'seeders');await key('ArrowDown');assert.equal(await js('document.activeElement.dataset.mediaChoice'),'size');await key('Escape');assert(await js('document.activeElement.classList.contains("media-choice-trigger")'));
  await click('.source-sort-field .media-choice-trigger');await click('[data-media-choice="size"]');assert.match(await js('document.querySelector(".source-sheet-row .source-row-provider").textContent'),/Kite/);
  await js('document.querySelector(".source-quality-group button[aria-pressed=true]").focus()');await key('ArrowRight');assert.match(await js('document.activeElement.getAttribute("aria-label")'),/2K/);
  await byText('.source-quality-group button','720p');assert.deepEqual((await equalGeometry()).tabs,geometry.tabs);await wait('document.querySelectorAll(".source-sheet-row").length===12');
  await byText('.source-quality-group button','4K');assert.deepEqual((await equalGeometry()).tabs,geometry.tabs);await wait('document.querySelectorAll(".source-sheet-row").length===20');
  await byText('.source-quality-group button','1080p');await wait('document.querySelectorAll(".source-sheet-row").length===12');await wait('!!document.querySelector(".source-track-extra")');assert.deepEqual((await equalGeometry()).tabs,geometry.tabs);
  await js('[...document.querySelectorAll(".source-sheet-row")].find(r=>r.querySelector(".source-row-provider").textContent.includes("Harbor")&&r.querySelector(".source-track-extra")).querySelector(".source-release-toggle").click()');await wait('[...document.querySelectorAll(".source-release-panel")].some(p=>!p.hidden)');assert.match(await js('[...document.querySelectorAll(".source-release-panel")].find(p=>!p.hidden).textContent'),/20 tracks/);assert.match(await js('[...document.querySelectorAll(".source-release-panel")].find(p=>!p.hidden).textContent'),/Coastal Cinema Archive/);await js('[...document.querySelectorAll(".source-release-toggle")].find(b=>b.getAttribute("aria-expanded")==="true").click()');await equalGeometry();
  await click('.source-release-toggle');assert.equal(await js('document.querySelector(".source-release-panel").hidden'),false);assert.match(await js('document.querySelector(".source-release-panel").textContent'),/Fixture.S02E03/);await click('.source-release-toggle');await checkScroll('.source-sheet-dialog');
  await click('.source-title-back');assert(Math.abs(await js('document.querySelector(".detail-dialog").scrollTop')-titleScrollBefore)<1.5,'Title scroll position restored');assert(await js('!!document.querySelector(".episode-redesign")'));assert(!(await js('!!document.querySelector(".source-sheet-dialog")')));assert(await js('document.documentElement.classList.contains("hasimio-detail-open")'));
  await click('.close-dialog');assert(!(await js('document.documentElement.classList.contains("hasimio-detail-open")')));await openSettings();
  await js('(()=>{const el=document.querySelector(".playback-palette-field select");el.value="mineral";el.dispatchEvent(new Event("change",{bubbles:true}));})()');assert.equal(await js('JSON.parse(localStorage.getItem("hasimio:settings")).sourcePalette'),'mineral');
  assert.equal(await js('document.documentElement.dataset.appearance'),'cinema');await shot('palette-settings.png');
  await win.reload();await openLibrary();await checkDetail('mineral');await js('document.querySelector(".detail-dialog").scrollTop=0');await sleep(950);await shot('consistent-mineral-title-1265.png');await checkEpisodeControls('mineral');await openSources();assert.equal(await js('document.querySelector(".source-sheet-dialog").dataset.sourcePalette'),'mineral');assert.equal(await style('.source-sheet','backgroundColor'),'rgb(42, 39, 44)');await checkSourceControls('mineral');assert.equal(await style('.source-seeders:not(.source-neutral)','color'),'rgb(194, 187, 177)');
  await js('document.querySelector(".source-sheet-dialog").scrollTop=0');await sleep(1250);await equalGeometry();assert((await countVisible())>=3);await shot('sources-mineral-1265.png');await checkInset('mineral');
  win.setContentSize(390,844);await js('document.querySelector(".source-sheet-dialog").scrollTop=0');await sleep(1250);
  assert(await js('document.querySelector(".source-sheet-dialog").scrollWidth<=document.querySelector(".source-sheet-dialog").clientWidth'));await equalGeometry();await checkSourceControls('mineral');assert.equal(await style('.source-seeders:not(.source-neutral)','color'),'rgb(194, 187, 177)');await shot('sources-mobile-mineral.png');await checkSourceGutter('390-mobile');await click('.source-title-back');await js('document.querySelector(".detail-dialog").scrollTop=0');await sleep(950);await checkDetail('mineral');await shot('consistent-mineral-title-mobile.png');await openSources();
  win.setContentSize(320,800);await sleep(350);await equalGeometry();assert(await js('document.querySelector(".source-sheet-dialog").scrollWidth<=document.querySelector(".source-sheet-dialog").clientWidth'));
  win.setContentSize(1265,720);await js('document.documentElement.classList.add("hasimio-tv")');await sleep(250);await equalGeometry();await js('document.documentElement.classList.remove("hasimio-tv")');
  // Five-quality, 1056×708 configuration from the user's report, using only
  // synthetic source counts and a local fixture refresh.
  await js('fetch('+JSON.stringify(origin+'/fixture-five-qualities')+').then(r=>r.json())');await click('.source-refresh');await wait('document.querySelectorAll(".source-quality-group button").length===5');
  win.setContentSize(1056,708);await byText('.source-quality-group button','720p');await wait('document.querySelectorAll(".source-sheet-row").length===12');await equalGeometry(5);
  assert.match(await js('document.querySelector(".source-quality-group button[aria-pressed=true]").getAttribute("aria-label")'),/720p, 12 sources/);
  await shot('sources-mineral-1056-five-qualities.png');await checkSourceGutter('1056',{drag:true});await checkInset('mineral',5);
  await click('.source-title-back');await click('.close-dialog');await openSettings();await js('(()=>{const el=document.querySelector(".playback-palette-field select");el.value="graphite";el.dispatchEvent(new Event("change",{bubbles:true}));})()');assert.equal(await js('JSON.parse(localStorage.getItem("hasimio:settings")).sourcePalette'),'graphite');await win.reload();await openLibrary();await openSources();await wait('document.querySelectorAll(".source-quality-group button").length===5');
  win.setContentSize(1056,708);await byText('.source-quality-group button','720p');await wait('document.querySelectorAll(".source-sheet-row").length===12');await equalGeometry(5);
  await shot('sources-graphite-1056-five-qualities.png');await checkInset('graphite',5);
  await click('.source-title-back');await click('.close-dialog');await openSettings();await js('(()=>{const el=document.querySelector(".playback-palette-field select");el.value="mineral";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
  win.setContentSize(1440,900);
  await win.loadURL(origin+'/__approved_player');await wait('!!document.querySelector("[aria-label=\'Episode list\']")');await click('[aria-label="Episode list"]');
  await wait('document.querySelectorAll(".cinema-episode-item").length===12');assert.equal(await style('.cinema-menu[aria-label="Episodes"]','backgroundColor'),'rgb(42, 39, 44)');assert.equal(await js('document.querySelector(".cinema-episode-item.is-current .cinema-episode-state").textContent'),'Now playing');
  assert.equal(await style('.cinema-episode-item.is-current','backgroundColor'),'rgb(50, 42, 38)');assert.equal(await js('document.querySelectorAll(".cinema-episode-item")[11].disabled'),true);
  assert.equal(await style('.cinema-play','backgroundColor'),'rgb(226, 180, 100)');assert.equal(await style('.cinema-play','color'),'rgb(0, 0, 0)');assert.equal(await style('.cinema-play','borderRadius'),'50%');await sleep(1100);await shot('cinema-mineral.png');await checkScroll('.cinema-menu[aria-label="Episodes"]');
  await click('.cinema-episode-season .media-choice-trigger');await key('ArrowUp');assert.equal(await js('document.activeElement.dataset.mediaChoice'),'1');await key('Escape');assert(await js('document.activeElement.classList.contains("media-choice-trigger")'));
  await click('.cinema-episode-season .media-choice-trigger');await click('[data-media-choice="1"]');assert.equal(await js('document.querySelectorAll(".cinema-episode-item").length'),5);
  await click('.cinema-episode-season .media-choice-trigger');await click('[data-media-choice="2"]');assert.equal(await js('document.querySelectorAll(".cinema-episode-item").length'),12);
  await byText('.cinema-episode-item','The Ferryman');await wait('!document.querySelector(".cinema-menu")');await click('[aria-label="Episode list"]');assert.equal(await js('document.querySelector(".cinema-episode-item.is-current .cinema-episode-num").textContent'),'E4');
  win.setContentSize(390,844);await sleep(300);assert(await js('document.querySelector(".cinema-menu").scrollWidth<=document.querySelector(".cinema-menu").clientWidth'));await shot('cinema-mobile-mineral.png');
  console.log('PASS: borderless title actions and round close, paired palettes, one modal scroll owner in title/Sources, responsive focus and restored context; centered stacked names and 1/2/3-digit counts, equal size, independent check, 6px spacing, subtle adjacent hover, warm selected fill and distinct row hover/focus in both palettes (5 and 6 qualities, actual 1056×708 and 1265×720); matched tab centers/sizes and stable row heights (single, dual, many languages, long/error metadata, all six qualities, narrow and TV-style layouts); real title entry and compact back, actual source filters/sort/details and verified tracks, default Graphite + durable Mineral selection, no horizontal overflow, Cinema selected and upcoming states, keyboard menus, overlay scrollbar zero gutter, equal insets and no layout shift. QA screenshots:',folder);
  app.exit(0);
 }catch(e){console.error(e);console.error(await js('document.body.innerText.slice(0,850)').catch(()=>''));app.exit(1)}
}
const runner=path.join(folder,'electron.cjs');await writeFile(runner,'const reviewColors = '+reviewColors.toString()+';\n('+run.toString()+')('+JSON.stringify({origin,folder,show:fixtureShow(),addon})+')');
try{const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;const child=spawn(require('electron'),[runner],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.pipe(process.stdout);child.stderr.pipe(process.stderr);const timeout=setTimeout(()=>child.kill(),130000);const [code]=await once(child,'exit');clearTimeout(timeout);assert.equal(code,0,'Approved Sources smoke failed')}finally{await server.close()}
