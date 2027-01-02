// Run from the repository root: node scripts/poster-captions-smoke.mjs [--tv]
// Offline Electron check; uses temporary browser storage, fixtures, and a hidden muted window.
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {_electron} from 'playwright';

const tv=process.argv.includes('--tv'), require=createRequire(import.meta.url);
const profile=await mkdtemp(path.join(tmpdir(),'hasimio-poster-captions-'));
await mkdir('.cache',{recursive:true});
const fixture=await mkdtemp(path.resolve('.cache','poster-captions-'));
const urlPath='/'+path.relative(process.cwd(),fixture).split(path.sep).join('/')+'/fixture.tsx';
let server,app;
try{
  await writeFile(path.join(fixture,'fixture.tsx'),`
import React from 'react';
import {createRoot} from 'react-dom/client';
import Poster,{PosterTitlesBelow,WideCard} from '/src/Poster';
import Settings from '/src/Settings';
import {usePlayerSettings} from '/src/use-player-settings';
import {applyInterfaceTheme} from '/src/interface-palette';
import {createProfile,selectProfile} from '/src/profile-storage';
import '/src/styles.css';
import '/src/interface-palette.css';
${tv?"import '/src/webos/tv.css'; document.documentElement.classList.add('hasimio-tv');":''}
const id=new URLSearchParams(location.search).get('profile')||'default';
selectProfile(id);
window.newProfile=()=>createProfile('Alternate',1).id;
const meta={id:'fixture-film',type:'movie',name:'A Sample Film',releaseInfo:'2005',genres:['Drama'],imdbRating:'8.1',poster:location.origin+'/cover.svg'};
const progress={position:120,duration:600,percent:20,completed:false,episode:'S1 E2'};
function Fixture(){
  const prefs=usePlayerSettings();
  const [saved,setSaved]=React.useState(true),[watched,setWatched]=React.useState(false);
  React.useEffect(()=>applyInterfaceTheme(prefs),[prefs]);
  return <PosterTitlesBelow.Provider value={prefs.showTitlesBelowPosters}>
    <button id="before">Before</button><section className="media-shelf" style={{width:700}}>
    <div className="poster-row wrap">
      <Poster meta={meta} saved onInfo={()=>window.details=true} onClick={()=>window.details=true}/>
      <Poster meta={{...meta,id:'b',name:'Another Film'}} saved={false} progress={{...progress,percent:100,completed:true}} onClick={()=>{}}/>
      <WideCard meta={{...meta,id:'c',name:'Continue Here'}} progress={progress} onClick={()=>{}}/>
      <Poster keepCaption meta={{...meta,id:'d',name:'Continue Wrapped'}} saved={false} progress={progress} onClick={()=>{}}/>
      <Poster meta={{...meta,id:'saved-action',name:'Saved Action',poster:location.origin+'/red-cover.svg'}} saved={saved} progress={watched?{...progress,completed:true,percent:100,status:'Watched'}:undefined} onToggleSave={()=>setSaved(value=>!value)} onToggleWatched={()=>setWatched(value=>!value)} onClick={()=>window.openedSaved=true}/>
    </div></section><Settings/>
  </PosterTitlesBelow.Provider>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`);
  server=await createServer({configFile:false,plugins:[react(),{name:'poster-caption-fixture',configureServer(s){
    s.middlewares.use(async(req,res,next)=>{
      if(req.url?.split('?')[0]==='/check'){
        res.setHeader('content-type','text/html');
        res.end(await s.transformIndexHtml('/check','<html><body><div id="root"></div><script type="module" src="'+urlPath+'"></script></body></html>')); return;
      }
      if(req.url==='/red-cover.svg'){res.setHeader('content-type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><rect width="100%" height="100%" fill="#e12642"/><path d="M0 180L160 65V240H0Z" fill="#861a34"/></svg>');return;}
      if(req.url==='/cover.svg'){res.setHeader('content-type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="240"><rect width="100%" height="100%" fill="#567"/></svg>');return;}
      next();
    });
  }}],define:{'import.meta.env.VITE_WEBOS':JSON.stringify(tv?'true':'false')},
    cacheDir:path.join(fixture,'vite'),optimizeDeps:{entries:[path.join(fixture,'fixture.tsx')]},server:{host:'127.0.0.1',port:0,hmr:false,watch:{ignored:['**/.cache/**','**/release/**','**/dist/**']},fs:{allow:[process.cwd(),await realpath('node_modules/@fontsource-variable/dm-sans'),await realpath('node_modules/@fontsource-variable/manrope'),path.dirname(require.resolve('vite/package.json'))]}}});
  await server.listen();
  const base=server.resolvedUrls.local[0],origin=new URL(base).origin;
  const runner=path.join(fixture,'runner.cjs');
  await writeFile(runner,`const {app,BrowserWindow,session}=require('electron');
app.setPath('userData',${JSON.stringify(profile)}); app.commandLine.appendSwitch('mute-audio');
app.whenReady().then(()=>{session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:/^https?:/.test(d.url)&&new URL(d.url).origin!==${JSON.stringify(origin)}}));
const win=new BrowserWindow({show:false,width:1050,height:850,webPreferences:{backgroundThrottling:false}}); win.webContents.setAudioMuted(true); win.loadURL("about:blank");});`);
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  app=await _electron.launch({executablePath:require('electron'),args:[runner],env,timeout:60000});
  const page=await app.firstWindow(); page.setDefaultTimeout(20000);await page.emulateMedia({reducedMotion:"reduce"});await page.goto(base+"check");
  const card=page.getByRole('button',{name:/^A Sample Film, 2005, Movie/});
  const overlay=card.locator('.poster-caption-overlay');
  const pref=page.getByRole('checkbox',{name:'Show titles below posters'});
  await card.waitFor(); await pref.waitFor({state:'attached'});
  assert.equal(await pref.isChecked(),false);
  assert.equal(await card.locator(':scope > strong,:scope > .poster-meta').count(),0);
  assert.equal(await overlay.evaluate(el=>getComputedStyle(el).opacity),'0');
  assert.match(await overlay.textContent(),/A Sample FilmMovie \u00b7 2005/);
  assert.equal(await card.locator('.saved-mark').count(),1);
  assert.equal(await page.locator('.poster-tag').count(),1);
  const wide=page.getByRole('button',{name:/^Continue Here/});
  const wideMarkup=await wide.innerHTML();
  assert.equal(await wide.locator(':scope > strong').count(),1);
  assert.equal(await wide.locator('[role=progressbar]').count(),1);
  assert.equal(await page.getByRole('button',{name:/^Continue Wrapped/}).locator(':scope > .poster-meta.is-progress').count(),1);
  const hasOpacity=value=>page.waitForFunction(v=>getComputedStyle(document.querySelector('.poster-caption-overlay')).opacity===v,value);
  const before=await card.boundingBox();
  await card.hover(); await hasOpacity('1'); assert.deepEqual(await card.boundingBox(),before);
  await page.mouse.move(0,0);
  await page.locator('#before').focus(); await page.keyboard.press('Tab'); await hasOpacity('1');
  assert.equal(await card.evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('Tab'); await hasOpacity('1');
  await page.getByRole('button',{name:'Details for A Sample Film'}).click(); assert.equal(await page.evaluate(()=>window.details),true);
  await pref.check(); await overlay.waitFor({state:'detached'});
  assert.equal(await card.locator(':scope > strong').innerText(),'A Sample Film');
  assert.match(await card.locator(':scope > .poster-meta').innerText(),/2005\s*Movie/);
  assert.equal(await wide.innerHTML(),wideMarkup);
  await card.hover(); assert.equal(await card.locator('.poster-caption-overlay').count(),0);
  await page.reload(); await pref.waitFor({state:'attached'}); assert.equal(await pref.isChecked(),true);
  const other=await page.evaluate(()=>window.newProfile()); assert.equal(typeof other,'string');
  await page.goto(base+'check?profile='+other); await pref.waitFor({state:'attached'}); assert.equal(await pref.isChecked(),false);
  await page.goto(base+'check'); await pref.waitFor({state:'attached'}); assert.equal(await pref.isChecked(),true);
  await pref.uncheck(); await overlay.waitFor({state:'attached'});
  const savedCard=page.getByRole('button',{name:/^Saved Action, 2005, Movie/});
  const slot=savedCard.locator('xpath=..');
  await savedCard.scrollIntoViewIfNeeded();
  await page.mouse.move(0,0);
  if(tv){
    const badge=savedCard.locator('.saved-mark');
    assert.equal(await badge.count(),1);assert.equal(await badge.locator(".lucide-bookmark").count(),1);
    const resting=await badge.boundingBox();
    await savedCard.hover();assert.equal(await badge.evaluate(el=>getComputedStyle(el).opacity),'1');
    await page.keyboard.press('Tab');await savedCard.focus();assert.deepEqual(await badge.boundingBox(),resting);
    assert.equal(await slot.locator('.poster-save').count(),0,'webOS keeps native details action path');
    console.log('PASS webOS: saved badge remains visible on focus/hover, no desktop popup added.');
  }else{
    const action=slot.locator('.poster-save'),menu=page.getByRole('menu',{name:'Actions for Saved Action'});
    const check=action.locator('.poster-saved-glyph'),dots=action.locator('.poster-menu-glyph');
    const proof=await mkdtemp(path.resolve('.cache','saved-action-proof-'));
    console.log('Saved action screenshots: '+proof);
    for(const captions of [false,true]){
      if(await pref.isChecked()!==captions){await pref.setChecked(captions);}
      await savedCard.scrollIntoViewIfNeeded();await page.mouse.move(0,0);await page.locator('#before').focus();
      await page.evaluate(captions=>{document.activeElement?.blur();document.documentElement.dataset.cardSize=captions?'small':'medium';},captions);
      await savedCard.scrollIntoViewIfNeeded();await page.waitForTimeout(300);
      await action.waitFor();assert.equal(await savedCard.locator('.saved-mark').count(),0,'one control, no duplicate status badge');
      assert.equal(await action.evaluate(el=>getComputedStyle(el).opacity),'1');
      assert(await check.isVisible());assert.equal(await check.locator('xpath=self::*[contains(@class,"lucide-bookmark")]').count(),1);assert(!(await dots.isVisible()));
      const resting=await action.boundingBox(),art=await savedCard.locator('.poster-image').boundingBox();
      assert.equal(resting.width,resting.height);assert.equal(resting.width,captions?30:32);assert.equal(Math.round(art.x+art.width-resting.x-resting.width),8);
      async function capture(name){const bounds=await slot.boundingBox();const rect={x:Math.floor(bounds.x),y:Math.floor(bounds.y),width:Math.ceil(bounds.width),height:Math.ceil(bounds.height)};
        const payload=await app.evaluate(async({BrowserWindow},rect)=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(rect)).toPNG().toString('base64'),rect);
        assert(payload.length>100);await writeFile(path.join(proof,name),Buffer.from(payload,'base64'));}
      if(!captions)await capture('red-poster-rest.png');
      await savedCard.hover({position:{x:Math.round(art.width/2),y:Math.round(art.height/2)}});
      assert.deepEqual(await action.boundingBox(),resting);assert(await check.isVisible());assert.equal(await check.locator('xpath=self::*[contains(@class,"lucide-bookmark")]').count(),1);assert(!(await dots.isVisible()));
      await action.hover();await page.waitForTimeout(300);
      assert.deepEqual(await action.boundingBox(),resting);assert(!(await check.isVisible()));assert(await dots.isVisible());
      const center=await dots.evaluate(svg=>{const b=svg.parentElement.getBoundingClientRect(),r=svg.getBoundingClientRect();return [r.x+r.width/2-b.x-b.width/2,r.y+r.height/2-b.y-b.height/2,r.width,r.height]});assert(center.slice(0,2).every(v=>Math.abs(v)<.05));assert.deepEqual(center.slice(2),[18,18]);
      const style=await action.evaluate(el=>{const s=getComputedStyle(el);return {border:s.borderTopColor,width:s.borderTopWidth,shadow:s.boxShadow,outline:s.outlineStyle,bg:s.backgroundColor,fg:s.color}});
      assert.equal(style.width,'1px');assert.notEqual(style.border,'rgba(0, 0, 0, 0)');assert.equal(style.shadow,'none');assert.equal(style.outline,'none');
      assert.equal(style.bg,'rgb(225, 38, 66)');assert.equal(style.fg,'rgb(255, 255, 255)');
      if(!captions)await capture('red-poster-hover.png');
      await page.mouse.move(0,0);await page.keyboard.press('Tab');await action.focus();
      assert.deepEqual(await action.boundingBox(),resting);assert(await dots.isVisible());
      assert.equal(await action.evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
      if(!captions)await capture('red-poster-keyboard.png');
      await action.press('ArrowDown');await menu.waitFor();assert.equal(await menu.locator('button:focus').count(),1);
      assert.equal(await menu.getByRole('menuitemcheckbox',{name:'Remove from Watch later'}).getAttribute('aria-checked'),'true');
      assert.equal(await menu.getByRole('menuitemcheckbox',{name:'Mark as watched'}).getAttribute('aria-checked'),'false');
      await page.keyboard.press('Escape');await menu.waitFor({state:'detached'});assert(await action.evaluate(el=>el===document.activeElement));
      console.log('PASS saved bookmark and ellipsis: identical bounds '+JSON.stringify(resting)+', fine adaptive border '+style.border+', keyboard ring, menu both actions; captions '+(captions?'ON':'OFF'));
    }
    await action.click();await menu.getByRole('menuitemcheckbox',{name:'Mark as watched'}).click();await action.click();
    assert.equal(await menu.getByRole('menuitemcheckbox',{name:'Mark as unwatched'}).getAttribute('aria-checked'),'true');
    await menu.getByRole('menuitemcheckbox',{name:'Remove from Watch later'}).click();assert(!(await action.evaluate(el=>el.classList.contains('pinned-saved-action'))));assert(await action.evaluate(el=>el.classList.contains('pinned-watched-action')));await page.mouse.move(0,0);await page.locator('#before').focus();assert(await action.locator('.poster-watched-glyph.lucide-check').isVisible());
    await action.click();await menu.getByRole('menuitemcheckbox',{name:'Add to Watch later'}).click();assert(await action.evaluate(el=>el.classList.contains('pinned-saved-action')));
    assert.equal(await page.evaluate(()=>window.openedSaved),undefined,'quick action must not open details');
  }
  console.log('PASS '+(tv?'webOS CSS/build mode':'desktop')+': compact default; hover and keyboard/remote focus; unchanged bounds, badges and Continue Watching; classic switch and persistence across reloads/profiles.');
}finally{
  try{await app?.close();}finally{await server?.close();
    // Both paths must belong to this particular fixture, never a project or user's real profile.
    assert.equal(path.dirname(fixture),path.resolve('.cache'));
    assert.ok(path.basename(fixture).startsWith('poster-captions-'));
    assert.equal(path.dirname(profile),path.resolve(tmpdir()));
    assert.ok(path.basename(profile).startsWith('hasimio-poster-captions-'));
    await rm(fixture,{recursive:true,force:true});await rm(profile,{recursive:true,force:true});
  }
}
