(function(){
'use strict';
const web='HasimioTV1.Hasimio', native='org.hasimio.player';
const op='http://tizen.org/appcontrol/operation/default', prefix='hasimio.proof.';
const key='hasimio-device:player-pending-v1', ttl=21600000;
const app=window.tizen && tizen.application;
let timer,verified;
const failures=Object.freeze({
  'error-clean':'This video could not play. Try Play again or choose another source.',
  'error-lookup-clean':'The source provider could not be reached. Try again or choose Sources.',
  'error-empty-clean':'No playable source was found. Choose another source.',
  'error-tracker-clean':'The source could not find a connection. Try another source or try again later.',
  'error-no-peers-clean':'No available peers were found. Choose another source.',
  'error-metadata-clean':'The video file could not be verified. Choose another source.',
  'error-buffer-clean':'The source could not buffer enough video. Choose another source.',
  'error-pieces-clean':'Not enough verified video data arrived. Choose another source.',
  'error-decoder-clean':'This TV had trouble playing the video. Try a different source.',
  'error-timeout-clean':'Playback timed out. Try again or choose another source.',
  'error-source-clean':'There was a problem playing this source. Try another source.'
});
// V4 explicitly distinguishes failures after confirmed playback has begun.
// Earlier generic / decoder / source outcomes may occur on either side of
// the first frame; they must never be presented as a definite startup error.
const interruptions=Object.freeze({
  'error-seek-clean':'The requested seek could not be completed. Press Play again or choose another source.',
  'error-interrupted-clean':'Video playback stopped unexpectedly. Press Play again or choose another source.'
});
const startupErrors=['error-lookup-clean','error-empty-clean','error-tracker-clean','error-no-peers-clean','error-metadata-clean','error-buffer-clean','error-pieces-clean'];
const own=(record,value)=>Object.prototype.hasOwnProperty.call(record,value);
function show(message,error=false,heading='Playback problem'){
  const host=document.querySelector('dialog[open]')||document.body;
  if(!host){document.addEventListener('DOMContentLoaded',()=>show(message,error,heading),{once:true});return;}
  const old=document.getElementById('tv-player-report');if(old)old.remove();
  const banner=document.createElement('div');
  banner.id='tv-player-report';banner.setAttribute('role',error?'alert':'status');
  banner.style.cssText='box-sizing:border-box;position:fixed;left:50%;bottom:4vh;transform:translateX(-50%);width:32rem;max-width:86vw;z-index:2147483647;padding:.7rem 1rem;border-radius:.5rem;background:#222;color:#fff;border-left:.23rem solid '+(error?'#d41a38':'#727272')+';font:500 .9rem/1.4 sans-serif;pointer-events:none';
  if(error){
    const summary=document.createElement('strong');summary.textContent=heading;summary.style.cssText='display:block;margin-bottom:.3rem;font-size:1rem';banner.appendChild(summary);
  }
  const copy=document.createElement('div');copy.textContent=message;banner.appendChild(copy);
  host.appendChild(banner);
  clearTimeout(timer);timer=setTimeout(()=>banner.remove(),error?14000:6500);
}

function clearLaunch(){const el=document.getElementById('tv-player-launch');if(el)el.remove();}
function launchScreen(){
  clearLaunch();const host=document.querySelector('dialog[open]')||document.body;if(!host)return;
  const layer=document.createElement('section');layer.id='tv-player-launch';layer.setAttribute('role','status');
  layer.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;background:#09080a;color:#fff;pointer-events:none;font-family:sans-serif';
  const inner=document.createElement('div');inner.style.cssText='width:44vw;max-width:560px';
  const brand=document.createElement('strong');brand.textContent='HASIMIO';brand.style.cssText='border-left:5px solid #de1c38;padding-left:14px;letter-spacing:.24em;font-size:20px';
  const title=document.createElement('h2');title.textContent='Preparing your video';title.style.cssText='font-size:38px;line-height:1.15;margin:32px 0 28px';
  const rail=document.createElement('div');rail.style.cssText='height:4px;background:#383136';const mark=document.createElement('div');mark.style.cssText='width:18%;height:100%;background:#de1c38';rail.appendChild(mark);
  inner.append(brand,title,rail);layer.appendChild(inner);host.appendChild(layer);
}
function pending(){
  const raw=localStorage.getItem(key);
  if(raw===null)return null;
  if(raw.length===46 && /^[0-9]{13}:[a-f0-9]{32}$/.test(raw)){
    const age=Date.now()-Number(raw.slice(0,13));
    if(age>=0 && age<ttl)return raw.slice(14);
  }
  localStorage.removeItem(key);
  return null;
}
function validate(request,token){
  if(!token || !request || request.callerAppId!==native)return null;
  const ac=request.appControl;
  const empty=x=>x==null||x==='';
  if(!ac || ac.operation!==op || !empty(ac.uri)||!empty(ac.mime)||!empty(ac.category))return null;
  const data=ac.data;
  if(!Array.isArray(data)||data.length<2||data.length>16)return null;
  const seen=new Set();
  let nonce,result;
  for(const entry of data){
    const name=entry.key;
    if(typeof name!=='string'||!name||name.length>128||/[\x00-\x1f\x7f-\x9f]/.test(name)||seen.has(name))return null;
    seen.add(name);
    if(name!==prefix+'nonce' && name!==prefix+'result'){
      if(name.toLowerCase().startsWith('hasimio.'))return null;
      continue;
    }
    let value=entry.value;
    if(Array.isArray(value)&&value.length===1)value=value[0];
    if(typeof value!=='string'||value.length>32)return null;
    if(name===prefix+'nonce')nonce=value;else result=value;
  }
  if(nonce===token && /^test-(lookup|empty|tracker|no-peers|metadata|buffer|pieces|decoder|cancel|playing-[0-9]{1,5}|status-[345][0-9]{2})$/.test(result))return result;
  if(nonce===token && /^(ended|stopped):[0-9]{1,5}:[0-9]{1,5}$/.test(result))return result;
  return nonce===token && (['completed-clean','cancelled-clean','paused-stop-clean'].includes(result)||own(failures,result)||own(interruptions,result))?result:null;
}
function current(){
  const me=app.getCurrentApplication();
  if(me.appInfo.id!==web)throw Error();
  return me;
}
function receive(){
  try{
    const token=pending();
    if(!token)return;
    const result=validate(current().getRequestedAppControl(),token);
    if(!result)return;
    localStorage.removeItem(key);clearLaunch();
    verified={nonce:token,result};
    window.dispatchEvent(new Event('hasimio-player-return'));
    if(result.startsWith('test-')){testResult(result.slice(5));return;}
    if(result.indexOf(':')>0){show(result.startsWith('ended:')?'Playback complete':'Playback stopped');return;}
    if(own(interruptions,result)){show(interruptions[result],true,'Playback interrupted');return;}
    if(own(failures,result)){show(failures[result],true,startupErrors.includes(result)?'Playback could not start':'Playback problem');return;}
    show({'completed-clean':'Playback complete','cancelled-clean':'Playback stopped','paused-stop-clean':'Playback stopped'}[result]);
  }catch(e){show('Unable to verify player return.');}
}
function play(kind,budget,value,resume=0,subtitleVideo,subtitleLanguage){
  let token,accepted=false,watch;
  function failed(){
    try{if(token && pending()===token)localStorage.removeItem(key);else if(token)return;}catch(e){}
    clearTimeout(watch);clearLaunch();show('Hasimio Player could not open. Check the TV player version or choose another source.',true,'Player could not open');
  }
  try{
    if(![16,30,48].includes(budget))throw Error();
    const includeSubtitles=subtitleVideo!==undefined;
    if(includeSubtitles){
      // v5 is only the exact current catalogue video, never a URL, provider
      // account or arbitrary native intent. The native companion revalidates.
      if((kind!=='peer'&&kind!=='lookup') || typeof subtitleVideo!=='string' || !/^tt[0-9]{5,12}(?::[0-9]{1,4}:[0-9]{1,5})?$(?![\s\S])/.test(subtitleVideo))throw Error();
      if(kind==='lookup'&&value!==subtitleVideo)throw Error();
      subtitleLanguage=typeof subtitleLanguage==='string'&&/^[a-z]{2,3}(?:-[a-z]{2})?$(?![\s\S])/.test(subtitleLanguage)?subtitleLanguage:'eng';
    }else if(subtitleLanguage!==undefined)throw Error();

    if((kind==='peer'||kind==='lookup') && localStorage.getItem('hasimio-device:single-play-peer-v2')!=='1')return show('Peer playback is off. You can enable it in Extensions.');
    if(kind==='mp4'){
      // API 5 native HTTPS cannot pin the validated destination while keeping
      // TLS intact. Only the exact built-in diagnostic is permitted here.
      // An arbitrary typed link requires the user's separate Play video action.
      if(value!=='https://media.w3.org/2010/05/bunny/movie.mp4')
        return show('Custom links cannot use Hasimio Player on this TV. Choose Play video instead.',true,'Player link unavailable');
    }else if((kind==='torrentio' && value==='tt1254207')){
      // Fixed public movie only.
    }else if(kind==='lookup'){
      if(!/^tt[0-9]{5,12}(?::[0-9]{1,4}:[0-9]{1,5})?$/.test(value)||!Number.isInteger(resume)||resume<0||resume>=21600)throw Error();
      if(resume)value+='/'+resume;
    }else if(kind==='peer'){
      if(typeof value!=='string'||!/^[a-f0-9]{40}\/(-1|0|[1-9]\d{0,2})$/.test(value)||Number(value.split('/')[1])>255)return show('Unsupported torrent file.');
      if(!Number.isInteger(resume)||resume<0||resume>=21600)throw Error();
      if(resume)value+='/'+resume;
    }else if(kind!=='clip'||value!=='v1')throw Error();
    current();
    // A deliberate new press after returning manually invalidates a stranded
    // session. Late callbacks can never consume its replacement.
    const before=localStorage.getItem(key);
    if(pending() && Date.now()-Number(before.slice(0,13))<4000)return;
    token=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>('0'+v.toString(16)).slice(-2)).join('');
    const field=(k,v)=>new tizen.ApplicationControlData(prefix+k,[v]);
    const intent=includeSubtitles?['play-v5:'+kind,budget,value,subtitleVideo,subtitleLanguage].join('|'):['play-v4:'+kind,budget,value].join('|');
    const ac=new tizen.ApplicationControl(op,null,null,null,[field('intent',intent),field('nonce',token)]);
    localStorage.setItem(key,Date.now()+':'+token);
    if(pending()!==token)throw Error();
    const oldReport=document.getElementById('tv-player-report');if(oldReport)oldReport.remove();
    launchScreen();
    watch=setTimeout(()=>{
      if(document.hidden||pending()!==token)return;
      if(!accepted)failed();else clearLaunch();
    },8000);
    app.launchAppControl(ac,native,function(){},failed,{onsuccess:function(){accepted=true;},onfailure:failed});
    return token;
  }catch(e){failed();}
}
let runId=0;
function dismiss(){
  runId++;
  const box=document.getElementById('torrentio-check');
  if(box)box.remove();
}
function panel(message){
  const old=document.getElementById('torrentio-check');
  if(old){old.querySelector('p').textContent=message;return;}
  const box=document.createElement('section');
  box.id='torrentio-check';
  box.style.cssText='position:fixed;inset:0;left:0;right:0;top:0;bottom:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;flex-direction:column;background:#101315;color:#fff;text-align:center;padding:6vw;font:26px/1.5 sans-serif';
  box.innerHTML='<small style="letter-spacing:4px;color:#ff9955">HASIMIO   /   TV STREAM TEST</small><h1 style="font-size:48px;margin:20px">Torrentio · Big Buck Bunny</h1><p role="status" style="max-width:85%;white-space:pre-line"></p><small style="color:#ccc;margin-top:35px">Blender Foundation · 2008 · CC BY 3.0     •     Back to Hasimio</small>';
  box.querySelector('p').textContent=message;
  document.body.appendChild(box);
}
window.addEventListener('keydown',e=>{
  if(!document.getElementById('torrentio-check'))return;
  e.stopImmediatePropagation();e.preventDefault();
  if(e.keyCode===10009||e.keyCode===27||e.key==='Escape')dismiss();
},true);
function testResult(stage){
  const description={
    lookup:'The TV could not retrieve or parse the Torrentio response.',
    empty:'No matching playable torrent in the Torrentio response.',
    tracker:'Torrentio returned a source. Neither UDP tracker replied to the announce.',
    'no-peers':'Torrentio returned a source. No eligible public peers were listed.',
    metadata:'Tracker found peers. No compatible peer supplied verified movie metadata.',
    buffer:'A peer responded but could not fill the startup buffer.',
    pieces:'Verified metadata. No verified media bytes reached the decoder.',
    decoder:'Media bytes reached the player. Sustained playback was not verified.',
    cancel:'Stopped before playback.'
  };
  const msg=stage.startsWith('playing-')?'Playback verified · '+stage.slice(8)+' seconds on the TV':stage.startsWith('status-')?'Torrentio responded with HTTP '+stage.slice(7):description[stage];
  const draw=()=>panel(msg+'\nNative session closed · 0 charged cache bytes · 0 clients');
  if(document.body)draw();else document.addEventListener('DOMContentLoaded',draw,{once:true});
}
async function checkTorrentio(){
  const budget=Number(localStorage.getItem('hasimio-device:tv-media-buffer-mb'));
  panel('Preparing your playback check…');
  const sent=play('torrentio',[16,30,48].includes(budget)?budget:30,'tt1254207');
  if(!sent)panel('The player is busy or unavailable. Press Back, then retry from Direct playback.');
}
window.runTorrentioCheck=checkTorrentio;
window.hasimioPlayer=Object.freeze({play,take:function(){const v=verified;verified=undefined;return v;}});
window.addEventListener('appcontrol',receive);
document.addEventListener('visibilitychange',()=>{clearLaunch();if(!document.hidden)receive();});
receive();
})();
