// Deterministic lifecycle regression test. The actual hook is transpiled in
// memory with a minimal hook scheduler; no actual browser/network/receiver.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),ts=require('typescript');
const {webcrypto}=require('node:crypto'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src','casting.ts'),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
const response=body=>({ok:true,json:async()=>body});
function hook({native=true,fetchImpl,session,context}={}){
  const slots=[],timers=new Map(),calls=[];let cursor=0,effects=[],seq=0;
  const react={
    useState(init){const i=cursor++;const s=slots[i]??=( {value:typeof init==='function'?init():init} );return [s.value,v=>s.value=typeof v==='function'?v(s.value):v]},
    useRef(init){const i=cursor++;return slots[i]??={current:init}},
    useEffect(fn){const i=cursor++;const s=slots[i]??={};if(!s.active)effects.push(()=>{s.active=true;s.cleanup=fn()})}
  };
  const ctx=context??{getCurrentSession:()=>session,setOptions(){},addEventListener(){},removeEventListener(){},endCurrentSession(){throw Error('Receiver-wide stop is forbidden in automatic teardown')}};
  const media={
    DEFAULT_MEDIA_RECEIVER_APP_ID:'mock',
    MetadataType:{GENERIC:0},StreamType:{BUFFERED:'BUFFERED'},
    MediaInfo:class {constructor(contentId,contentType){Object.assign(this,{contentId,contentType})}},
    GenericMediaMetadata:class {},LoadRequest:class {constructor(info){this.media=info}},StopRequest:class {}
  };
  const ex={};
  vm.runInNewContext(code,{exports:ex,require:p=>p==='react'?react:p==='./engine'?{engineUrl:x=>x}:null,navigator:{userAgent:native?'Electron':'Chrome'},crypto:webcrypto,AbortSignal,AbortController,Uint8Array,URL,
    window:{cast:{framework:{CastContext:{getInstance:()=>ctx}}},chrome:{cast:{media,AutoJoinPolicy:{ORIGIN_SCOPED:'origin'}}}},
    fetch:(p,opts)=>{calls.push({p,opts});return fetchImpl?fetchImpl(p,opts):Promise.resolve(response({available:true,scopedCancellation:true,active:false}));},
    setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq;},clearTimeout(i){timers.delete(i);},console});
  return {calls,timers,render(){cursor=0;effects=[];const x=ex.useChromecast({url:'https://example.invalid/mock.mp4',title:'Mock',position:0});for(const fn of effects)fn();return x},
    unmount(){for(const slot of slots)slot.cleanup?.()},fire(ms){for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}}};
}
async function nativeHookTests(){
  const old=hook({fetchImpl:()=>Promise.resolve(response({available:true,active:false}))});
  old.render();await flush();assert.equal(old.render().backend,'none');old.unmount();assert.ok(!old.calls.some(c=>c.p.includes('/stop')));
  const start=deferred();const h=hook({fetchImpl:p=>p.endsWith('/start')?start.promise:Promise.resolve(response({available:true,scopedCancellation:true,active:false}))});
  h.render();await flush();const state=h.render();assert.equal(state.backend,'native');
  const work=state.start('mock');const sent=h.calls.find(c=>c.p.endsWith('/start'));const id=JSON.parse(sent.opts.body).castId;
  assert.match(id,/^[a-f\d]{32}$/);
  h.unmount();assert.equal(h.calls.at(-1).p,'/api/cast/cancel?castId='+id);
  start.resolve(response({device:{name:'mock'}}));assert.equal((await work).ok,false);
  assert.ok(h.calls.filter(c=>c.p.includes('/cancel')).every(c=>c.p==='/api/cast/cancel?castId='+id));assert.ok(!h.calls.some(c=>c.p.includes('/stop')));
  // A pre-existing cast was not started here and must survive cleanup.
  const pre=hook({fetchImpl:()=>Promise.resolve(response({available:true,scopedCancellation:true,active:true,device:{name:'external'}}))});
  pre.render();await flush();assert.equal(pre.render().active,true);pre.unmount();assert.ok(!pre.calls.some(c=>c.p.includes('/stop')));
  // Poll after response, never pile new polls while the status call hangs.
  let blockedSignal,statusCount=0;
  const polling=hook({fetchImpl:(p,opts)=>{
    if(!p.endsWith('/status')||++statusCount===1)return Promise.resolve(response({available:true,scopedCancellation:true,active:false}));
    blockedSignal=opts.signal;
    return new Promise((_,reject)=>blockedSignal.addEventListener('abort',()=>reject(Error('Cancelled')),{once:true}));
  }});
  polling.render();await flush();assert.equal(statusCount,1);assert.equal(polling.timers.size,1);
  polling.fire(5000);await flush();assert.equal(statusCount,2);assert.equal(polling.timers.size,0);
  polling.fire(5000);assert.equal(statusCount,2);polling.unmount();assert.equal(blockedSignal.aborted,true);
  await flush();assert.equal(polling.timers.size,0);
  console.log('PASS native hook: cancel-before-response, no global Stop, pre-existing cast preserved, single-flight poll cleanup');
}
function sdkFake(){
  const d=deferred(),listeners=new Set(),stops=[];let current,load,loadCalls=0;
  const media=(id,marker)=>({mediaSessionId:id,media:{customData:{hasimioCastId:marker}},stop(){stops.push(id)}});
  const session={
    getCastDevice:()=>({friendlyName:'mock TV'}),getMediaSession:()=>current,
    addEventListener(event,fn){assert.equal(event,'media_session');listeners.add(fn)},
    removeEventListener(event,fn){listeners.delete(fn)},
    loadMedia(req){loadCalls++;load=req;return d.promise}
  };
  return {session,d,stops,listeners,get marker(){return load?.media?.customData?.hasimioCastId},get calls(){return loadCalls},
    change(id,marker){current=media(id,marker);for(const cb of [...listeners])cb()}};
}
async function sdkHookTests(){
  const f=sdkFake();f.change(1,'external');const h=hook({native:false,session:f.session});
  h.render();await flush();const state=h.render();assert.equal(state.backend,'sdk');
  const work=state.start();await flush();assert.match(f.marker,/^[a-f\d]{32}$/);
  h.unmount();assert.deepEqual(f.stops,[]);assert.equal(f.listeners.size,1);
  // A newer/other sender's media appears first; it is never stopped.
  f.change(2,'newer');assert.deepEqual(f.stops,[]);
  // The pending owned media actually reaches the receiver later.
  f.change(3,f.marker);assert.deepEqual(f.stops,[3]);assert.equal(f.listeners.size,0);
  f.d.resolve(null);assert.equal((await work).ok,false);assert.deepEqual(f.stops,[3]);
  const g=sdkFake();g.change(5,'external');const joined=hook({native:false,session:g.session});
  joined.render();await flush();joined.unmount();assert.deepEqual(g.stops,[]);assert.equal(g.listeners.size,0);
  const x=sdkFake(),older=hook({native:false,session:x.session});
  older.render();await flush();const late=older.render().start();await flush();older.unmount();
  x.change(6,'new-owner');x.d.resolve(null);assert.equal((await late).ok,false);assert.deepEqual(x.stops,[]);
  older.fire(15000);assert.equal(x.listeners.size,0);
  // Cancel while the SDK device chooser is still pending: don't send LOAD.
  const chosen=deferred(),y=sdkFake();let sess;
  const context={getCurrentSession:()=>sess,setOptions(){},addEventListener(){},removeEventListener(){},requestSession:()=>chosen.promise,endCurrentSession(){throw Error('No global stop')}};
  const chooser=hook({native:false,context});chooser.render();await flush();
  const choosing=chooser.render().start();await flush();chooser.unmount();sess=y.session;chosen.resolve(null);
  assert.equal((await choosing).ok,false);assert.equal(y.calls,0);assert.deepEqual(y.stops,[]);
  console.log('PASS SDK hook: late media-specific stop, newer/external untouched, timeout removes watcher, cancelled chooser never loads');
}
async function controllerTests(){
  const {createCastController}=await import(pathToFileURL(path.join(root,'server','cast.mjs')).href);
  const target={id:'mock',name:'Mock TV',host:'192.0.2.1'};
  const aLoad=deferred(),events=[];let clients=0;
  const ctl=createCastController({discover:async()=>[target],mediaOrigins:async()=>[],connectionFactory:()=>{
    const n=++clients;return {connect:async()=>{},launch:async()=>{},load:async()=>{events.push('load:'+n);return n===1?aLoad.promise:{mediaSessionId:n}},
      stopOwnedMedia:async id=>events.push('owned:'+n+':'+id),stopSession:async()=>events.push('global:'+n),close:()=>events.push('close:'+n),status:()=>({mediaSessionId:n})};
  }});
  const args=castId=>({deviceId:'mock',url:'https://example.invalid/mock.mp4',castId});
  const a=ctl.start(args('a'));const failed=assert.rejects(a,/cancelled/);
  await flush();assert.deepEqual(events,['load:1']);
  const b=ctl.start(args('b'));const stopping=ctl.stop('a');aLoad.resolve({mediaSessionId:1});
  await failed;await b;await stopping;
  assert.deepEqual(events,['load:1','owned:1:1','load:2']);assert.ok(ctl.status().active);
  await ctl.stop('a');assert.ok(ctl.status().active);assert.deepEqual(events,['load:1','owned:1:1','load:2']);
  await ctl.stop('b');assert.equal(ctl.status().active,false);assert.equal(events.at(-1),'owned:2:2');
  await ctl.stop('c');await assert.rejects(ctl.start(args('c')),/cancelled/);assert.equal(clients,2);
  // Cancellation during discovery/launch must not issue a global or unknown-session media stop.
  const launch=deferred(),ev=[];
  const ctl2=createCastController({discover:async()=>[target],mediaOrigins:async()=>[],connectionFactory:()=>({
    connect:async()=>{},launch:()=>launch.promise,load:async()=>{throw Error('Should never load')},
    stopSession:async()=>ev.push('global'),stopOwnedMedia:async()=>ev.push('owned'),close:()=>ev.push('close'),status:()=>({})
  })});
  const w=ctl2.start(args('d'));const aborted=assert.rejects(w,/cancelled/);await flush();const close=ctl2.stop('d');launch.resolve();
  await aborted;await close;assert.deepEqual(ev,['close']);
  console.log('PASS native controller: cancellation queued behind newer start is scoped; old owner cannot stop successor; stop-before-start; cancel-before-load preserves receiver');
}
(async()=>{await nativeHookTests();await sdkHookTests();await controllerTests();console.log('Casting lifecycle smoke passed (synthetic only).')})().catch(err=>{console.error(err);process.exitCode=1});

