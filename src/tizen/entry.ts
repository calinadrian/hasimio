import './compat';
import '../webos/bootstrap';
import './tizen.css';
// Static imports preserve classic-script execution; the compatibility layer and
// TV navigation run before React initializes the application.
import '../main';
const tv=(window as any).tizen;
if(tv?.tvinputdevice)for(const key of ['MediaPlay','MediaPause','MediaPlayPause','MediaStop','MediaRewind','MediaFastForward','ColorF0Red','ColorF1Green','ChannelUp','ChannelDown']){
 try{tv.tvinputdevice.registerKey(key);}catch{/* An unavailable key must not block startup. */}
}
document.addEventListener('keydown',e=>{
 const action:Record<number,string>={415:'play',19:'pause',10252:'toggle',413:'stop',412:'rewind',417:'forward'};
 const key=action[e.keyCode];if(!key)return;
 const player=document.querySelector<HTMLVideoElement>('.cinema-video,.live-tv-video');
 if(!player)return;
 e.preventDefault();
 if(key==='play')void player.play().catch(()=>{});
 else if(key==='pause')player.pause();
 else if(key==='toggle'){if(player.paused)void player.play().catch(()=>{});else player.pause();}
 else if(key==='stop'){document.querySelector<HTMLButtonElement>('.cinema-back')?.click();}
 else{try{player.currentTime=Math.max(0,player.currentTime+(key==='rewind'?-10:10));}catch{/* Unseekable live streams. */}}
});
