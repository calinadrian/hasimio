
declare global { interface Window {
  runTorrentioCheck?:()=>void;

}}

import {readTvBufferMb} from './tv-buffer';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Play,Pause,ShieldCheck} from 'lucide-react';
import Player from '../Player';
import {standaloneHttpsUrl} from './platform';
import './standalone-direct.css';

type AVPlay={
  open:(url:string)=>void;prepareAsync:(ok:()=>void,fail:(error:unknown)=>void)=>void;
  setDisplayRect:(x:number,y:number,w:number,h:number)=>void;setDisplayMethod?:(mode:string)=>void;
  setListener:(listener:Record<string,(...args:any[])=>void>)=>void;
  play:()=>void;pause:()=>void;stop:()=>void;close:()=>void;getState:()=>string;
  getCurrentTime:()=>number;getDuration:()=>number;seekTo?:(ms:number,ok?:()=>void,fail?:(e:unknown)=>void)=>void;
};
function samsungAVPlay():AVPlay|undefined{return (window as unknown as {webapis?:{avplay?:AVPlay}}).webapis?.avplay;}
function CapabilityReport(){
  const [cap,setCap]=useState('Not checked');
  const [cryptoStatus,setCryptoStatus]=useState('Checking');
  useEffect(()=>{
    let live=true;let worker:Worker|undefined;
    const local=typeof WebAssembly==='object';
    void (async()=>{try{if(!crypto?.subtle)throw Error();const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);const iv=new Uint8Array(12),data=new Uint8Array([1,2,3]);const enc=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);const dec=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,enc));if(dec[2]!==3)throw Error();if(live)setCryptoStatus('AES-GCM works');}catch{if(live)setCryptoStatus('Secure sync unavailable');}})();
    try{
      worker=new Worker(new URL('./tizen-socket-probe.js',document.baseURI).href);
      worker.onmessage=event=>{const report=event.data;if(live)setCap(report.sockets?'Socket API detected in worker (not tested)':report.engine?'Worker extension detected; socket API not confirmed':local?'WebAssembly only; socket extension not detected':'WebAssembly unavailable');worker?.terminate();};
      worker.onerror=()=>{if(live)setCap(local?'WebAssembly detected; worker probe could not run':'Worker probe unavailable');};
    }catch{setCap(local?'WebAssembly detected; worker probe could not run':'Worker probe unavailable');}
    const timer=setTimeout(()=>{if(live)setCap(old=>old==='Not checked'?'Worker probe did not respond':old);worker?.terminate();},5000);
    return()=>{live=false;clearTimeout(timer);worker?.terminate();};
  },[]);
  return <section className="settings-card samsung-capabilities"><h3>Samsung device check</h3><dl><div><dt>Native player</dt><dd>{samsungAVPlay()?'AVPlay detected':'HTML video'}</dd></div><div><dt>Secure local sync</dt><dd>{cryptoStatus}</dd></div><div><dt>WebAssembly check</dt><dd>{cap}</dd></div></dl><small>This read-only check opens no socket, starts no network service and does not promise torrent support.</small></section>;
}
function NativeDirect({url,onClose}:{url:string;onClose:()=>void}){
  const [state,setState]=useState('Opening video…'),[playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0),[failed,setFailed]=useState(false);
  const api=samsungAVPlay(),live=useRef(false),plane=useRef<HTMLObjectElement>(null);
  useEffect(()=>{live.current=true;let removeResize=()=>{};const fail=()=>{if(live.current){setFailed(true);setState('Samsung could not play this direct video. Try the browser player or a compatible MP4/HLS stream.');}};
    if(!api){fail();return;}
    try{
      api.open(url);
      const updateRect=()=>{try{const box=plane.current?.getBoundingClientRect();if(!box||!box.width||!box.height)return;const x=Math.max(0,Math.round(box.left/window.innerWidth*1920)),y=Math.max(0,Math.round(box.top/window.innerHeight*1080));const w=Math.min(1920-x,Math.max(1,Math.round(box.width/window.innerWidth*1920))),h=Math.min(1080-y,Math.max(1,Math.round(box.height/window.innerHeight*1080)));api.setDisplayRect(x,y,w,h);}catch{}};
      updateRect();api.setDisplayMethod?.('PLAYER_DISPLAY_MODE_LETTER_BOX');window.addEventListener('resize',updateRect);
      removeResize=()=>window.removeEventListener('resize',updateRect);
      api.setListener({onbufferingstart:()=>{if(live.current)setState('Buffering…');},onbufferingcomplete:()=>{if(live.current)setState('Ready');},oncurrentplaytime:(ms:number)=>{if(live.current)setTime(ms);},onstreamcompleted:()=>{if(live.current){setPlaying(false);setState('Finished');}},onerror:fail});
      api.prepareAsync(()=>{if(!live.current)return;try{updateRect();setDuration(api.getDuration()||0);api.play();setPlaying(true);setState('Playing');}catch{fail();}},fail);
    }catch{fail();}
    return()=>{live.current=false;removeResize();try{if(api&&['PLAYING','PAUSED','READY'].includes(api.getState()))api.stop();}catch{}try{api?.close();}catch{}};
  },[url,api]);
  const toggle=()=>{if(!api||failed)return;try{if(playing){api.pause();setPlaying(false);setState('Paused');}else{api.play();setPlaying(true);setState('Playing');}}catch{setFailed(true);setState('Playback failed.');}};
  const jump=(direction:number)=>{if(!api?.seekTo||!duration||failed)return;try{api.seekTo(Math.max(0,Math.min(duration-1000,time+direction*10000)),()=>{},()=>setState('Seeking is unavailable for this stream.'));}catch{setState('Seeking is unavailable for this stream.');}};
  const clock=(ms:number)=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
  return <div className="samsung-native-player cinema-player"><object ref={plane} type="application/avplayer" aria-hidden="true"/><div className="samsung-native-controls"><button className="button secondary cinema-back" onClick={onClose}><ArrowLeft size={18}/> Back</button><button className="button primary" disabled={failed} onClick={toggle}>{playing?<Pause size={18}/>:<Play size={18}/>} {playing?'Pause':'Play'}</button><button className="button secondary" disabled={!duration||failed} onClick={()=>jump(-1)}>−10s</button><button className="button secondary" disabled={!duration||failed} onClick={()=>jump(1)}>+10s</button><span>{clock(time)}{duration>0?' / '+clock(duration):''}</span><p role="status">{state}</p></div></div>;
}
declare global {
  interface Window {
    hasimioClipCheck?: {play:(budget:16|30|48)=>void};
  }
}
export default function StandaloneDirect(){
  const companion=window.hasimioClipCheck,player=window.hasimioPlayer;
  const [input,setInput]=useState(''),[error,setError]=useState(''),[playing,setPlaying]=useState<{url:string;native:boolean}>(),[test,setTest]=useState(false);
  const [testTime,setTestTime]=useState(0),[testError,setTestError]=useState(false),video=useRef<HTMLVideoElement>(null);
  const start=(native:boolean)=>{const url=standaloneHttpsUrl(input.trim());if(!url){setError('Enter an HTTPS video or HLS link without username or password.');return;}setError('');setTest(false);setPlaying({url,native});};
  if(playing)return playing.native?<NativeDirect url={playing.url} onClose={()=>setPlaying(undefined)}/>:<Player stream={{url:playing.url}} title="Direct video" onClose={()=>setPlaying(undefined)}/>;
  return <section className="samsung-standalone">
    <div className="section-intro"><h1>Direct playback</h1><span className="count-label">Samsung standalone</span></div>
    {player&&window.runTorrentioCheck&&<div className="settings-card"><h2>Torrentio · Big Buck Bunny</h2><p>Blender Foundation · CC BY 3.0 · Account-free TV playback check. Starting this test contacts public peers and shares your IP address and the content hash.</p><button className="button primary" onClick={()=>window.runTorrentioCheck?.()}>Test Torrentio on TV</button></div>}
    {companion && <div className="settings-card clip-card">
      <h2>Offline companion check</h2>
      <p>Generated clip • {readTvBufferMb()} MB cache limit • TV only</p>
      <button className="button primary" type="button" onClick={()=>companion.play(readTvBufferMb())}>Play in Hasimio Clip Player</button>
      <p>OK pauses or resumes. Left and Right seek. Back stops and returns.</p>
    </div>}
    <div className="settings-card"><h2><ShieldCheck size={21}/> Runs entirely on your TV</h2><p>Play compatible HTTPS video and HLS links, or use a direct-link extension in Discover. Choose Play video for your own links. Hasimio Player's rolling-cache link test is limited to the built-in Open Cinema test link on this TV.</p>
    <form className="install-form" onSubmit={event=>{event.preventDefault();start(false);}}><label htmlFor="direct-video-url">Video or HLS link</label><input id="direct-video-url" type="url" required autoComplete="off" spellCheck={false} placeholder="https://…" value={input} onChange={event=>{setInput(event.target.value);setError('');}}/><button className="button primary" type="submit"><Play size={17}/> Play video</button>{samsungAVPlay()&&<button className="button secondary" type="button" onClick={()=>start(true)}>Samsung native player</button>}</form>
    {player&&<button type="button" className="button secondary" onClick={()=>player.play('mp4',readTvBufferMb(),'https://media.w3.org/2010/05/bunny/movie.mp4')}>Try Open Cinema · Big Buck Bunny</button>}
    {error&&<p role="alert">{error}</p>}<small>Links are not saved here. Use media you are authorized to access.</small></div>
    <div className="settings-card"><h2>Offline playback test</h2><p>This built-in silent test video uses the TV decoder, with no network or account.</p><button className="button secondary" onClick={()=>{setTestTime(0);setTestError(false);setTest(true);}}>Play local test video</button>{player&&<button type="button" className="button secondary" onClick={()=>player.play('clip',readTvBufferMb(),'v1')}>Test Hasimio Player</button>}{test&&<div className="samsung-test-video"><video ref={video} autoPlay muted controls playsInline src={new URL('./tizen-standalone-test.mp4',document.baseURI).href} onTimeUpdate={event=>setTestTime(event.currentTarget.currentTime)} onError={()=>setTestError(true)}/><p role="status">{testError?'The TV decoder could not open the fixture.':testTime>0?'Playing / '+testTime.toFixed(1)+' seconds':'Starting test…'}</p><button className="button secondary" onClick={()=>{video.current?.pause();setTest(false);}}>Stop test</button></div>}</div>
    <CapabilityReport/>
  </section>;
}





