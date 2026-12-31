// Offline, silent integration regression for playback intent versus late episode metadata.
// Run from project root: node scripts/episode-selection-race-smoke.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {_electron} from 'playwright';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'hasimio-episode-race-'));
const entry=`
import React,{useRef} from 'react';import {createRoot} from 'react-dom/client';
import DetailDialog from '/src/DetailDialog';import {defaultSettings} from '/src/preferences';
const title={id:'kitsu:111',type:'series',category:'anime',name:'Generated show',description:'QA',videos:[]},noop=()=>{};
function Test(){const ref=useRef(null);return <><button onClick={()=>ref.current.open(title,{play:true})}>Start generated show</button><DetailDialog ref={ref} addons={[]} library={[]} history={{}} preferences={{...defaultSettings,muted:true,autoSubtitles:false}} engine={{state:'ready',version:'1'}} saved={()=>false} keepImdbTitle={()=>true} cardProgress={()=>undefined} onToggleSave={noop} onToggleWatched={noop} onUpdateMeta={noop} onRememberProgressMetadata={noop} onOpenActor={noop} onManageExtensions={noop} getBrowseRow={()=>undefined}/></>;}
window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
createRoot(document.getElementById('root')).render(<Test/>);`;
const delayed=`
export {completeMetadata,findImdbAnime,kitsu} from '/src/catalogs';
export const needsMetadata=()=>true;
export async function loadMetadata(title,addons,signal,partial){
  const final={...title,videos:[1,2].map(n=>({id:'kitsu:111:'+n,season:1,episode:n,title:'QA Episode '+n,released:'2020-01-01'}))};
  partial(final);await new Promise(resolve=>{window.finishEpisodeMetadata=resolve;});return final;
}`;
let server,app;
try{
  const fixtures={name:'delayed-episode-input',enforce:'pre',
    resolveId(id,from){if(id==='./catalogs'&&from?.endsWith('/DetailDialog.tsx'))return '/episode-meta.js';if(id==='/episode-entry.jsx')return id;},
    load(id){if(id==='/episode-meta.js')return delayed;if(id==='/episode-entry.jsx')return entry;},
    configureServer(vite){vite.middlewares.use((req,res,next)=>{
      if(req.url==='/qa.html')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta charset=utf-8><div id=root></div><script type=module>import R from "/@react-refresh";R.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>t=>t;window.__vite_plugin_react_preamble_installed__=true;</script><script type=module src="/episode-entry.jsx"></script>');
      if(req.url?.startsWith('/api/'))return res.writeHead(200,{'Content-Type':'application/json'}).end('{}');
      next();
    });}};
  server=await createServer({configFile:false,plugins:[fixtures,react()],logLevel:'error',clearScreen:false,cacheDir:path.join(temp,'vite'),optimizeDeps:{entries:['index.html']},server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']}}});
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
  const runner=path.join(temp,'main.cjs');
  await fs.writeFile(runner,`const {app,BrowserWindow,session}=require('electron');app.commandLine.appendSwitch('mute-audio');app.setPath('userData',${JSON.stringify(path.join(temp,'profile'))});app.whenReady().then(()=>{session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith(${JSON.stringify(origin+'/')})&&!d.url.startsWith('about:')&&!d.url.startsWith('data:')&&!d.url.startsWith('blob:')}));global.win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});global.win.webContents.setAudioMuted(true);global.win.loadURL('about:blank');});`);
  app=await _electron.launch({executablePath:createRequire(import.meta.url)('electron'),args:[runner]});const page=await app.firstWindow();page.setDefaultTimeout(20000);page.on("pageerror",error=>console.error(error.message));console.log("Started isolated episode-selection test");
  for(const manual of [true,false]){
    await page.goto(origin+'/qa.html');await page.getByText('Start generated show',{exact:true}).click();
    const choices=page.locator('.episode-select');await choices.nth(1).waitFor();
    if(manual)await choices.nth(1).click();
    const wanted=manual?'QA Episode 2':'QA Episode 1';const chosen=page.locator('.episode-select[aria-current="true"]');
    assert((await chosen.innerText()).includes(wanted));await page.evaluate(()=>window.finishEpisodeMetadata());
    await page.waitForFunction(()=>!document.body.innerText.includes('Loading details'));
    assert((await chosen.innerText()).includes(wanted),'Delayed metadata changed the selected episode');
    console.log('PASS '+(manual?'manual Episode 2 is retained':'without manual input Episode 1 remains the default'));
  }
}finally{
  await app?.close();await server?.close();const d=await fs.realpath(temp),p=await fs.realpath(os.tmpdir());
  if(path.dirname(d)===p&&path.basename(d).startsWith('hasimio-episode-race-'))await fs.rm(d,{recursive:true,force:true,maxRetries:3,retryDelay:120});
}
