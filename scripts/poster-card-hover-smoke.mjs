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
import Poster,{WideCard} from '/src/Poster';
import {applyInterfaceTheme} from '/src/interface-palette';
import '/src/styles.css';
import '/src/interface-palette.css';
const progress={position:1,duration:1,percent:100,completed:true,status:'Watched'};
const cases=[{id:'empty',name:'Unmarked movie',type:'movie',saved:false,watched:false,width:160},{id:'save',name:'Watch later movie',type:'movie',saved:true,watched:false,width:160},{id:'watch',name:'Watched series',type:'series',saved:false,watched:true,width:160},{id:'both',name:'Both movie',type:'movie',saved:true,watched:true,width:160},{id:'narrow',name:'Narrow watched',type:'series',saved:false,watched:true,width:110},{id:'tiny',name:'Tiny saved and watched',type:'movie',saved:true,watched:true,width:81},{id:'wide',name:'Wide saved series',type:'series',saved:true,watched:false,width:210,wide:true},{id:'rank',name:'Ranked saved series',type:'series',saved:true,watched:false,width:160,rank:1},{id:'save-only',name:'Saved direct',type:'movie',saved:true,watched:false,width:160,single:true}];
function Sample({c}){const [saved,setSaved]=React.useState(c.saved),[watched,setWatched]=React.useState(c.watched);const meta={id:c.id,type:c.type,name:c.name,releaseInfo:'2005',poster:location.origin+'/red-cover.svg',background:location.origin+'/red-cover.svg'};const common={meta,saved,onClick:()=>window.opened=c.id,onToggleSave:()=>setSaved(v=>!v),onToggleWatched:c.single?undefined:()=>setWatched(v=>!v),progress:watched?progress:undefined};return <div data-fixture={c.id} style={{width:c.width,minWidth:0}}>{c.wide?<WideCard {...common}/>:<Poster {...common} rank={c.rank}/>}</div>}
function Fixture(){const [prefs,setPrefs]=React.useState({interfaceTheme:'crimson',appearance:'oled'});window.setPalette=setPrefs;React.useEffect(()=>applyInterfaceTheme(prefs),[prefs]);return <><button id="before">Before</button><button id="peer-primary" className="button primary">Play</button><section className="media-shelf" style={{display:'flex',flexWrap:'wrap',alignItems:'flex-start',gap:12,maxWidth:1020,margin:'12px'}}>{cases.map(c=><Sample key={c.id} c={c}/>)}</section></>}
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
  await page.waitForFunction(()=>typeof window.setPalette==='function');
  const proof=await mkdtemp(path.resolve('.cache','poster-card-hover-proof-'));console.log('Poster state proof: '+proof);
  const testCases=[{name:'Crimson',prefs:{interfaceTheme:'crimson',appearance:'oled'}},{name:'Cinema',prefs:{interfaceTheme:'classic',appearance:'cinema'}},{name:'OLED',prefs:{interfaceTheme:'classic',appearance:'oled'}},{name:'Custom pale',prefs:{interfaceTheme:'crimson',appearance:'oled',interfacePalette:{accent:'#ffeafa',background:'#fafafa',text:'#151515',surface:'#e9e9e9',hover:'#bdadbe'}}},{name:'Custom dark',prefs:{interfaceTheme:'crimson',appearance:'oled',interfacePalette:{accent:'#060018',background:'#111111',text:'#f5f0e6',surface:'#343434',hover:'#0d1035'}}}];
  const luminance=s=>s.match(/\d+/g).slice(0,3).map(Number).map(c=>{const x=c/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  const inspect=button=>button.evaluate(el=>{const rect=el.getBoundingClientRect(),svg=[...el.querySelectorAll('svg')].find(x=>getComputedStyle(x).display!=='none'&&getComputedStyle(x).visibility!=='hidden'),r=svg?.getBoundingClientRect(),s=getComputedStyle(el),b=svg?.getBBox(),c=b&&new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(svg.getScreenCTM());return {width:rect.width,height:rect.height,x:rect.x,y:rect.y,svgW:r?.width,svgH:r?.height,dx:r&&r.x+r.width/2-rect.x-rect.width/2,dy:r&&r.y+r.height/2-rect.y-rect.height/2,inkX:c&&c.x-rect.x-rect.width/2,inkY:c&&c.y-rect.y-rect.height/2,glyph:svg?.getAttribute('class'),bg:s.backgroundColor,fg:s.color,stroke:svg&&getComputedStyle(svg).stroke,focus:el.matches(':focus-visible'),outline:s.outlineStyle,opacity:s.opacity}});
  const check=(a,label)=>{assert.equal(a.width,a.height,label+' circle');assert.equal(a.svgW,18,label+' svg width');assert.equal(a.svgH,18,label+' svg height');assert(Math.abs(a.dx)<.06&&Math.abs(a.dy)<.06,label+' exact box center '+JSON.stringify(a));assert(Math.abs(a.inkX)<.7&&Math.abs(a.inkY)<.7,label+' actual painted geometry '+JSON.stringify(a));};
  const action=id=>page.locator(`[data-fixture=${id}] .poster-save`),keys=['empty','save','watch','both','narrow','tiny','wide','rank','save-only'];
  const shot=async(name)=>{const cap=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'));await writeFile(path.join(proof,name+'.png'),Buffer.from(cap,'base64'));};
  for(const test of testCases){await page.evaluate(p=>window.setPalette(p),test.prefs);await page.waitForTimeout(100);await page.evaluate(()=>document.documentElement.dataset.cardSize='small');const peer=page.locator('#peer-primary'),pr=await peer.boundingBox();await page.mouse.move(pr.x+pr.width/2,pr.y+pr.height/2);const shared=await peer.evaluate(e=>{const s=getComputedStyle(e);return {bg:s.backgroundColor,fg:s.color}});if(test.name==='Crimson')assert.deepEqual(shared,{bg:'rgb(225, 38, 66)',fg:'rgb(255, 255, 255)'});
    for(const id of (test.name==='Crimson'?['empty','save','watch','both','narrow']:['empty','save','watch'])){const a=action(id);await a.evaluate(el=>el.scrollIntoView({block:'nearest'}));await page.mouse.move(0,0);await page.evaluate(()=>document.querySelector('#before').focus({preventScroll:true}));const rest=await inspect(a);check(rest,'idle '+test.name+' '+id);const art=await page.locator(`[data-fixture=${id}] .poster-image`).boundingBox();await page.mouse.move(art.x+art.width/2,art.y+art.height/2);const cardHover=await inspect(a);check(cardHover,'card hover');assert.equal(cardHover.bg,shared.bg,test.name+' card-hover fill equals actual Play button');assert.equal(cardHover.fg,shared.fg,test.name+' card-hover ink equals Play');assert.equal(cardHover.glyph,rest.glyph,'status remains identifiable when hovering just the card');assert.equal(cardHover.width,rest.width);assert.equal(cardHover.x,rest.x);assert.equal(cardHover.y,rest.y);if(test.name==='Crimson'&&id==='empty')await shot('red-on-card-hover');await page.mouse.move(rest.x+rest.width/2,rest.y+rest.height/2);const circle=await inspect(a);assert(circle.glyph.includes('lucide-ellipsis'));assert.equal(circle.bg,shared.bg);assert.equal(circle.fg,shared.fg);check(circle,'circle hover');assert(contrast(circle.bg,circle.fg)>=4.5);if(test.name==='Crimson'&&id==='save')await shot('red-on-circle-hover');await page.mouse.move(0,0);await page.evaluate(()=>document.querySelector('#before').focus({preventScroll:true}));const left=await inspect(a);assert.equal(left.bg,rest.bg,'idle fill restored');assert.equal(left.glyph,rest.glyph,'idle glyph restored');}
    const save=action('save');await page.keyboard.press('Tab');await save.focus();const keyboard=await inspect(save);assert(keyboard.focus&&keyboard.outline==='solid');check(keyboard,'keyboard');assert.equal(keyboard.bg,shared.bg);assert.equal(keyboard.fg,shared.fg);assert(keyboard.glyph.includes('lucide-ellipsis'));await page.evaluate(()=>document.querySelector('#before').focus({preventScroll:true}));console.log('PASS '+test.name+': card-hover, circle-hover and keyboard-active exactly match actual primary button '+shared.bg+' / '+shared.fg+'; idle restored, centered geometry, focus ring.');
  }
  console.log('PASS shared poster hover color across five palettes.');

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
