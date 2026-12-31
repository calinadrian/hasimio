import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const require=createRequire(import.meta.url),base=path.resolve('.cache/romanian-availability-smoke');
await mkdir(base,{recursive:true});
const folder=await mkdtemp(path.join(base,'run-'));
const modal=process.argv.includes('--modal');
let sourceRequests=0,mediaRequests=0,catalogRequests=0,active=0,peak=0;const scanned=[],completed=[];
const fixtureIds=[...Array.from({length:60},(_,i)=>'tt'+(9001000+i))];
const positive=new Set([fixtureIds[13],fixtureIds[16],fixtureIds[37],fixtureIds[52],...(modal?[fixtureIds[0]]:[])]);
const meta=(id,name)=>({id,type:'series',name,description:'Synthetic catalog fixture',releaseInfo:'2026',poster:'/fixture/poster.svg'});
const send=(res,json,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(json));};
const vite=await createServer({configFile:false,optimizeDeps:{entries:['index.html']},plugins:[react(),{
  name:'romanian-availability-fixture',configureServer(server){server.middlewares.use((req,res,next)=>{
    const u=decodeURIComponent(req.url??'');if(!u.startsWith('/fixture/'))return next();
    if(u==='/fixture/stats')return send(res,{sourceRequests,catalogRequests,peak,mediaRequests,scanned,completed});
    if(u==='/fixture/poster.svg'){res.setHeader('Content-Type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="300" height="450" fill="#444"/></svg>');}
    if(u.includes('/catalog/series/romanian')){catalogRequests++;const skip=Number(/skip=(\d+)/.exec(u)?.[1]??0),ids=fixtureIds.slice(skip,skip+50);return send(res,{metas:ids.map(id=>meta(id,'Romanian '+id.slice(-2))),hasMore:skip+ids.length<fixtureIds.length,nextSkip:skip+ids.length});}
    if(u.includes('/catalog/series/unfiltered'))return send(res,{metas:[meta('tt99999999','Ordinary series')],hasMore:false});
    if(u.includes('/meta/series/')){const id=/series\/(tt\d+)/.exec(u)?.[1];return send(res,{meta:{...meta(id,'Romanian '+id.slice(-2)),videos:id===fixtureIds[2]?[]:[{id:id+':1:3',season:1,episode:3,title:'Fixture episode'}]}});}
    if(u.includes('/stream/series/')){
      sourceRequests++;active++;peak=Math.max(peak,active);
      const id=/series\/(tt\d+):1:3/.exec(u)?.[1];
      scanned.push(id);if(!id){active--;return send(res,{error:'Invented episode ID'},400);}
      setTimeout(()=>{active--;if(res.destroyed)return;completed.push(id);return id===fixtureIds[1]?send(res,{error:'Temporary fixture failure'},502):send(res,{streams:positive.has(id)?[{url:'https://fixture.invalid/never-fetch.mp4'}]:[]});},modal?600:100);
      return;
    }
    if(u.includes('.mp4'))mediaRequests++;
    return send(res,{},404);
  });}
}],server:{host:'127.0.0.1',port:0,watch:{ignored:['**/.cache/**']}}});
await vite.listen();const url=vite.resolvedUrls.local[0];
const migrations=[...new Set((await readFile('src/catalogs.ts','utf8')).match(/hasimio:[a-z-]+-v1/g))];
async function run({url,folder,migrations,modal}){
  const {app,BrowserWindow,session}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
  app.setPath('userData',folder+'/profile');app.commandLine.appendSwitch('mute-audio');await app.whenReady();session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith(url)&&!d.url.startsWith('about:')&&!d.url.startsWith('data:')&&!d.url.startsWith('blob:')}));
  const win=new BrowserWindow({show:false,width:1280,height:960,webPreferences:{backgroundThrottling:false}});
  win.webContents.setAudioMuted(true);const js=s=>win.webContents.executeJavaScript(s,true);
  const wait=async s=>{for(let i=0;i<350;i++){if(await js(`(async()=>Boolean(${s}))()`))return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out: '+s+' '+await js('document.body.innerText.slice(0,500)'));};
  const shelf=`document.querySelector('section[aria-label="Romanian series"]')`;
  const names=()=>js(`Array.from((${shelf}).querySelectorAll('.poster-card')).map(c=>c.getAttribute('aria-label'))`);
  try{
    await win.loadURL(new URL('/favicon.png',url).href);
    const addon={url:url+'fixture/catalog/manifest.json',enabled:true,manifest:{id:'org.hasimio.titles',name:'Hasimio Titles',description:'Fixture',version:'1',resources:['catalog','meta'],types:['series'],idPrefixes:['tt'],catalogs:[{id:'romanian',type:'series',name:'Romanian series',extra:[{name:'skip'}]},{id:'unfiltered',type:'series',name:'Ordinary series'}]}};
    const provider={url:url+'fixture/source/manifest.json',enabled:true,manifest:{id:'fixture.provider',name:'Metadata-only source fixture',description:'Fixture',version:'1',resources:['stream'],types:['series'],idPrefixes:['tt'],catalogs:[]}};
    await js(`localStorage.clear();localStorage.setItem('hasimio:addons',${JSON.stringify(JSON.stringify([addon,provider]))});for(const key of ${JSON.stringify([...migrations,'hasimio:default-catalogs-v1'])})localStorage.setItem(key,'done');`);
    await win.loadURL(url);
    await wait(`!!(${shelf})`);
    assert.equal((await names()).length,0,'Unchecked titles are never shown');
    const stats=()=>js("fetch('/fixture/stats').then(r=>r.json())");
    const count="fetch('/fixture/stats').then(r=>r.json()).then(s=>s.sourceRequests)";
    if(modal){
      await js(`(${shelf}).scrollIntoView()`);
      await wait(`(${shelf}).querySelectorAll('.poster-card').length===1`);
      await wait(`(await (${count}))>14`); // second chunk has completed some rows
      await js(`(${shelf}).querySelector('.poster-card').click()`);
      await wait('!!document.querySelector("dialog.detail-dialog[open]")');
      const before=await stats(),visited=new Set(before.completed);
      const left=await js(`(${shelf}).querySelector('.poster-row').scrollLeft`);
      await new Promise(r=>setTimeout(r,2000));
      const whileOpen=await stats();
      assert.equal(await js('!!document.querySelector("dialog.detail-dialog[open]")'),true);
      assert(whileOpen.scanned.slice(before.scanned.length).every(id=>id==='tt9001000'),'Background providers must be idle while details are open');
      await js('document.querySelector("dialog.detail-dialog .close-dialog").click()');
      await wait('!document.querySelector("dialog.detail-dialog[open]")');
      await wait(`(await (${count}))>${whileOpen.sourceRequests}`);
      await wait(`(await (${count}))>=35&&!(${shelf}).querySelector('.shelf-status')?.textContent`);
      const resumed=await stats();assert.deepEqual((await names()).map(n=>n.split(',')[0]),['Romanian 00','Romanian 13','Romanian 16']);
      assert(resumed.scanned.slice(whileOpen.scanned.length).every(id=>!visited.has(id)),'Completed title checks are reused after resume');
      assert.equal(await js(`(${shelf}).querySelector('.poster-row').scrollLeft`),left,'Carousel stays in place');
      console.log('PASS actual Discover: background checks pause behind details, resume unfinished work after closing, and retain completed results and carousel position.');
      app.exit(0);return;
    }
    // The first complete batch has no sources. Move this actual shelf offscreen
    // during the filling cooldown: the next automatic batch must not start.
    await js(`(${shelf}).scrollIntoView()`);
    await wait(`(await (${count}))===11&&!(${shelf}).querySelector('.shelf-status')?.textContent`);
    assert.equal((await names()).length,0);
    await js(`(${shelf}).style.marginTop='200vh';window.scrollTo(0,0)`);
    await new Promise(r=>setTimeout(r,1500));
    assert.equal((await stats()).sourceRequests,11,'Hidden shelf must not continue background scanning');
    await js(`(${shelf}).scrollIntoView()`);
    await wait(`(await (${count}))===35&&!(${shelf}).querySelector('.shelf-status')?.textContent`);
    assert.deepEqual((await names()).map(n=>n.split(',')[0]),['Romanian 13','Romanian 16']);
    await new Promise(r=>setTimeout(r,1500));
    assert.equal((await stats()).sourceRequests,35,'Automatic scan bounded to three chunks');
    assert.equal(await js(`Array.from((${shelf}).querySelectorAll('button')).some(b=>b.textContent.includes('Check more titles'))`),false);
    assert.equal(await js('Array.from(document.querySelectorAll(".poster-card")).some(c=>c.getAttribute("aria-label")?.startsWith("Ordinary series"))'),true,'Other catalogs remain unfiltered');
    const more=`(${shelf}).querySelector('[aria-label="Scroll Romanian series right"]')`;
    assert.equal(await js(`!!(${more})&&!(${more}).disabled`),true,'Normal next arrow is available when only a few posters fit');
    await js(`(${more}).click()`);
    await wait(`(await (${count}))===47&&!(${shelf}).querySelector('.shelf-status')?.textContent`);
    assert.deepEqual((await names()).map(n=>n.split(',')[0]),['Romanian 13','Romanian 16','Romanian 37']);
    await js(`(${more}).click()`);
    await wait(`(await (${count}))===49&&!(${shelf}).querySelector('.shelf-status')?.textContent`);
    assert.equal((await names()).length,3,'A fully empty chunk does not discard positives or stop paging');
    await js(`(${more}).click()`);
    await wait(`(await (${count}))===59&&!(${shelf}).querySelector('.shelf-status')?.textContent`);
    assert.deepEqual((await names()).map(n=>n.split(',')[0]),['Romanian 13','Romanian 16','Romanian 37','Romanian 52']);
    await fs.writeFile(folder+'/verified.png',(await win.webContents.capturePage()).toPNG());
    await js(`localStorage.setItem('hasimio:addons',${JSON.stringify(JSON.stringify([addon,{...provider,enabled:false}]))});window.dispatchEvent(new Event('hasimio:remote-data'));`);
    await wait(`!!(${shelf})&&(${shelf}).querySelectorAll('.poster-card').length===0`);
    await js(`(${shelf}).scrollIntoView()`);
    await wait(`(${shelf}).querySelector('.romanian-availability-note')?.textContent?.includes('No series sources enabled')`);
    assert.equal((await names()).length,0);
    await win.reload();await wait(`!!(${shelf})`);
    assert.equal((await names()).length,0,'No stale positives restored from home cache');
    // A profile/add-on change allows a fresh check, but leaving the Discover
    // route during that check must cancel any queued title/provider requests.
    const baseline=(await stats()).sourceRequests;
    assert.equal(baseline,59);
    await js(`localStorage.setItem('hasimio:addons',${JSON.stringify(JSON.stringify([addon,provider]))});window.dispatchEvent(new Event('hasimio:remote-data'));`);
    await wait(`!!(${shelf})&&!!(${more})`);
    await js(`(${shelf}).scrollIntoView()`);
    await wait(`(await (${count}))>${baseline}`);
    await js(`document.querySelector('nav button[aria-label="Library"]').click()`);
    await wait(`!(${shelf})`);
    const atUnmount=(await stats()).sourceRequests;
    await new Promise(r=>setTimeout(r,1500));
    assert.equal((await stats()).sourceRequests,atUnmount,'Unmounting the shelf cancels queued source checks');
    console.log('PASS actual Discover: empty first batch, bounded visible-only auto scan, standard next arrow, no extra button, empty chunk paging, unchanged regular catalog, scope invalidation and no stale home cache.');
    app.exit(0);
  }catch(error){console.error(error);app.exit(1);}
}
const runner=path.join(folder,'electron.cjs');await writeFile(runner,`(${run.toString()})(${JSON.stringify({url,folder,migrations,modal})})`);
try{
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  const child=spawn(require('electron'),[runner],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.pipe(process.stdout);child.stderr.pipe(process.stderr);
  const timer=setTimeout(()=>child.kill(),55000);const [code]=await once(child,'exit');clearTimeout(timer);assert.equal(code,0);
  if(!modal){assert(sourceRequests>59&&sourceRequests<=71,'Only the active first chunk can begin before navigating away');assert(peak<=3,'Only three title workers query the single source concurrently');}assert.equal(mediaRequests,0);
  console.log({sourceRequests,catalogRequests,peak,mediaRequests});
}finally{await vite.close();}
