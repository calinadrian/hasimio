// Test the actual DetailDialog -> TorrentPlayer -> Player path with English-first language preference, two distinct failed sources, a late alias,
// and a silent generated Japanese-language-tagged fallback. No public media, real tracker or installed profile is used.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import ffmpeg from 'ffmpeg-static';
const require=createRequire(import.meta.url),dir=await mkdtemp(path.join(tmpdir(),'hasimio-anime-recovery-'));
const clip=path.join(dir,'silent.webm'),hash='a'.repeat(40),episode='kitsu:111:3';
let electron,server,origin,late=false,scenario='playable',attempts=[],downloads=0,englishDownloads=0,order=[];
const fixture=`
import React,{useRef} from 'react';import {createRoot} from 'react-dom/client';
import DetailDialog from '/src/DetailDialog.tsx';import {defaultSettings} from '/src/preferences';
import '/src/styles.css';import '/src/controls.css';
const meta={id:'kitsu:111',type:'series',category:'anime',name:'Generated animated story',seasonIds:['kitsu:111'],episodeDatesVersion:2,metadataFetchedAt:Date.now(),description:'Local test episode',videos:[{id:'kitsu:111:3',season:1,episode:3,title:'Generated episode',released:'2020-01-01'}]};
const addons=['first','late'].map(id=>({url:location.origin+'/'+id+'/manifest.json',manifest:{id,name:id,version:'1',description:'Local QA',resources:['stream'],types:['series'],catalogs:[]},enabled:true}));
const noop=()=>{};
function Fixture(){const ref=useRef(null);return <><button onClick={()=>ref.current.open(meta,{videoId:'kitsu:111:3',play:true})}>Start generated anime</button><DetailDialog ref={ref} addons={addons} library={[]} history={{}} preferences={{...defaultSettings,muted:true,autoSubtitles:false,audioLanguage:'eng'}} engine={{state:'ready',version:'1'}} saved={()=>false} keepImdbTitle={()=>true} cardProgress={()=>undefined} onToggleSave={noop} onToggleWatched={noop} onUpdateMeta={noop} onRememberProgressMetadata={noop} onOpenActor={noop} onManageExtensions={noop} getBrowseRow={()=>undefined}/></>;}
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
createRoot(document.getElementById('root')).render(<Fixture/>);`;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const json=(res,value,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const body=async req=>{let text='';for await(const chunk of req)text+=chunk;return JSON.parse(text||'{}');};
try{
 await promisify(execFile)(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=480x270:rate=24','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','8','-c:v','libvpx','-b:v','200k','-c:a','libopus','-metadata:s:a:0','language=jpn',clip],{windowsHide:true});
 const media=await readFile(clip);
 const plugin={name:'anime-local-fixture',configureServer(vite){
   vite.middlewares.use(async(req,res,next)=>{
     const u=new URL(req.url,'http://127.0.0.1');
     if(u.pathname==='/qa-anime.html'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module">import RefreshRuntime from "/@react-refresh";RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;</script><script type="module" src="/qa-anime.jsx"></script>');return;}
     if(u.pathname.startsWith('/first/stream/'))return json(res,{streams:[{infoHash:hash,name:'First English pack',title:'Generated.1080p.ENG',provider:'First',seeders:100,quality:'1080p'},{url:origin+'/failed-english.webm',provider:'Second English',title:'Generated.720p.ENG',quality:'720p'}]});
     if(u.pathname.startsWith('/late/stream/')){
       for(let i=0;i<120&&!englishDownloads;i++)await wait(100);
       await wait(1800); // Keep the third source genuinely outstanding after the first two fail.
       late=true;
       return json(res,{streams:[{infoHash:hash.toUpperCase(),fileIdx:7,provider:'Late alias',title:'Generated.1080p.ENG',seeders:120,quality:'1080p'},{url:origin+'/failed-english.webm#t=0',provider:'Duplicate English',title:'Generated.720p.ENG',quality:'720p'},{url:origin+'/silent.webm',provider:'Japanese backup',title:'Generated.1080p.JPN',quality:'1080p'}]});
     }
     if(u.pathname==='/api/torrents/swarm')return json(res,{seeders:{[hash]:100}});
     if(u.pathname==='/api/torrent-inspections')return json(res,{fileIndex:7,audioTracks:[{index:0,language:'eng',codec:'aac',default:true}],subtitleTracks:[]});
     if(u.pathname==='/api/torrents'&&req.method==='POST'){
       const input=await body(req);attempts.push(input);order.push('English pack');
       const id='b'.repeat(34)+String(attempts.length).padStart(2,'0');
       return json(res,{id,state:'buffering',files:[],downloaded:0,progress:0,numPeers:0},202);
     }
     if(/^\/api\/torrents\/[a-f\d]{36}$/.test(u.pathname)){
       if(req.method==='DELETE')return json(res,{stopped:true});
       return json(res,{id:u.pathname.split('/').at(-1),state:'error',error:'Synthetic bad pack',files:[],downloaded:0,progress:0,numPeers:0});
     }
     if(u.pathname==='/failed-english.webm'){if(!englishDownloads)order.push('English direct');englishDownloads++;if(scenario==='stalled'){res.writeHead(200,{'Content-Type':'video/webm'});res.flushHeaders();return;}res.writeHead(404).end();return;}
     if(u.pathname==='/silent.webm'){
       if(!downloads)order.push('Japanese backup');downloads++;
       if(scenario==='failed'){res.writeHead(404).end();return;}
       const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||''),from=m?Number(m[1]):0,to=m&&m[2]?Math.min(Number(m[2]),media.length-1):media.length-1;
       res.writeHead(m?206:200,{'Content-Type':'video/webm','Content-Length':to-from+1,'Accept-Ranges':'bytes',...(m?{'Content-Range':'bytes '+from+'-'+to+'/'+media.length}:{})});return res.end(media.subarray(from,to+1));
     }
     if(u.pathname.startsWith('/api/'))return json(res,{});
     return next();
   });
 },resolveId(id){if(id==='/qa-anime.jsx')return id;},load(id){if(id==='/qa-anime.jsx')return fixture;}};
 server=await createServer({configFile:false,plugins:[react(),plugin],logLevel:'error',clearScreen:false,cacheDir:path.join(dir,'vite'),optimizeDeps:{entries:['index.html']},server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']}}});
 await server.listen();origin='http://127.0.0.1:'+server.httpServer.address().port;
 const runner=path.join(dir,'main.cjs');
 await writeFile(runner,`const {app,BrowserWindow,session}=require('electron');app.commandLine.appendSwitch('mute-audio');app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');app.setPath('userData',${JSON.stringify(path.join(dir,'profile'))});app.whenReady().then(()=>{session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith(${JSON.stringify(origin)})&&!d.url.startsWith('data:')&&!d.url.startsWith('blob:')&&!d.url.startsWith('about:')}));global.win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});global.win.webContents.setAudioMuted(true);global.win.loadURL(${JSON.stringify(origin+'/qa-anime.html')});});`);
 electron=await _electron.launch({executablePath:require('electron'),args:[runner]});const page=await electron.firstWindow();
 page.setDefaultTimeout(20000);
 for(const target of ['playable','failed','stalled']){
   scenario=target;late=false;attempts=[];downloads=0;englishDownloads=0;order=[];
   await page.goto(origin+'/qa-anime.html');
   await page.evaluate(()=>{
     window.recoveryStatus={errors:[],waiting:false};
     const state=window.recoveryStatus;
     new MutationObserver(()=>{
       if([...document.querySelectorAll('.playback-loading-message')].some(el=>el.textContent.includes('Checking remaining sources')))state.waiting=true;
       for(const el of document.querySelectorAll('[role="alert"]')){
         const text=el.textContent||"";
         if(/synthetic bad pack|could not decode|stopped responding|playback/i.test(text)&&!state.errors.includes(text))state.errors.push(text);
       }
     }).observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});
   });
   await page.getByRole('button',{name:'Start generated anime'}).click();
   if(target!=='failed'){
     await page.waitForFunction(()=>{const v=document.querySelector('video');return v?.currentTime>0.4&&v.getVideoPlaybackQuality().totalVideoFrames>0;},undefined,{timeout:55000});
     assert.equal(await page.locator('.cinema-title').textContent().then(s=>s.includes('Generated episode')),true);
   }else{
     await page.getByRole('alert').filter({hasText:/could not decode|stopped responding|playback/i}).waitFor();
     assert.equal(await page.getByRole('button',{name:'Choose another source',exact:true}).isVisible(),true);
   }
   assert.deepEqual(attempts,[{infoHash:hash,videoId:episode}],target+' must not re-open the late alias');
   assert.ok(downloads>0&&englishDownloads>0,'Both distinct fallbacks must actually be requested');
   assert.deepEqual(order,['English pack','English direct','Japanese backup']);
   const recovery=await page.evaluate(()=>window.recoveryStatus);
   assert.equal(recovery.waiting,true,'The player should wait while the late provider responds');
   assert.equal(recovery.errors.length,target!=='failed'?0:1,'No terminal error before sources have actually run out');
   console.log('PASS '+target+': tried each of two English releases exactly once, then '+(target!=='failed'?(target==='stalled'?'recovered from HTTP 200 without frames; Japanese fallback decoded video':'decoded moving video from the Japanese fallback without a premature error'):'stopped at the actionable error'));
 }
}finally{
 await electron?.close();await server?.close();
 const target=await realpath(dir),parent=await realpath(tmpdir());if(path.dirname(target)===parent&&path.basename(target).startsWith('hasimio-anime-recovery-'))await rm(target,{recursive:true,force:true,maxRetries:3,retryDelay:120});
}