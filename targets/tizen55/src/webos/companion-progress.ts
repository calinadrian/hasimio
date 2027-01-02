import {profileStorage} from '../profile-storage';
import {progressKey,resumePosition,savedProgress,saveProgress} from '../playback-progress';
import {readTvBufferMb} from './tv-buffer';
import {playerSettings} from '../preferences';
import {nativeSubtitleVideo,nativeSubtitleLanguage} from './native-subtitle-video';
const slot='hasimio:pending-peer-v1';
const safe=(v:unknown):v is string=>typeof v==='string' && /^[a-zA-Z0-9:_-]{1,120}$/.test(v);

export function playPeer(file:string,type:string,title:string,id:string,lookup=false){
  const key=progressKey(type,id);
  const resume=Math.max(0,Math.min(21599,Math.floor(resumePosition(key))));
  const subtitleVideo=nativeSubtitleVideo(type,title,id);
  const nonce=subtitleVideo?window.hasimioPlayer?.play(lookup?'lookup':'peer',readTvBufferMb(),file,resume,subtitleVideo,nativeSubtitleLanguage(playerSettings().subtitleLanguage)):window.hasimioPlayer?.play(lookup?'lookup':'peer',readTvBufferMb(),file,resume);
  if(!nonce || ![type,title,id].every(safe))return;
  try{profileStorage.setItem(slot,JSON.stringify({nonce,type,title,id,started:Date.now()}));}catch{}
}

export function receiveProgress(){
  try{
    const reply=window.hasimioPlayer?.take();
    const raw=profileStorage.getItem(slot);
    if(!raw||raw.length>640)return;
    const pending=JSON.parse(raw);
    const {nonce,type,title,id,started}=pending;
    if(!Number.isSafeInteger(started)||Date.now()<started||Date.now()-started>=21600000){profileStorage.removeItem(slot);return;}
    if(!reply || nonce!==reply.nonce)return;
    profileStorage.removeItem(slot);
    if(![type,title,id].every(safe))return;
    const match=/^(ended|stopped):(\d{1,5}):(\d{1,5})$/.exec(reply.result);
    if(!match)return;
    const key=progressKey(type,id),pos=Number(match[2]),duration=Number(match[3]);
    if(pos<1||duration<1||duration>21600||pos>duration||(savedProgress(key)?.updatedAt??0)>started)return;
    const completed=match[1]==='ended';
    if(completed && duration-pos>3)return;
    saveProgress(key,pos,duration,{completed,titleKey:progressKey(type,title),videoId:id});
  }catch{/* An invalid or stale session never replaces history. */}
}

