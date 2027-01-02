import {useEffect,useState} from 'react';

// Standalone Samsung idle display. Time is device-local (no request), and
// the existing OLED-care drift controls its position. The long-idle variant
// is smaller and dimmer to minimize light emitted by the display.
function localClock(){const date=new Date();return String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');}
export function TvIdleClock({stage,spot}:{stage:'screen'|'dim'|'off';spot:[number,number]}){
  const [time,setTime]=useState(localClock);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    function update(){setTime(localClock());timer=setTimeout(update,60_000-Date.now()%60_000+30);}
    update();return()=>clearTimeout(timer);
  },[]);
  // Start centered; subsequent positions remain well inside the usable screen
  // at 100–150% interface size. No animation/extra GPU activity on legacy TVs.
  const initial=spot[0]===0&&spot[1]===0;
  const left=initial?50:50+(spot[0]-.45)*32,top=initial?50:50+(spot[1]-.45)*26;
  return <div className={'samsung-idle-clock idle-'+stage} style={{left:`${left}%`,top:`${top}%`}} aria-hidden="true"><time>{time}</time><span>Hasimio idle</span></div>;
}
