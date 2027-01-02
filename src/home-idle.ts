import {useEffect,useState} from 'react';
import {DRIFT_EVERY,driftSpot} from './pause-stages';
import {isTizenStandalone} from './webos/platform';

// OLED care for TV home. Keep the existing 2-minute and 10-minute thresholds;
// Samsung uses a black, drifting clock, while other platforms keep their art.
export type HomeIdleStage='none'|'dim'|'off';
export const HOME_IDLE_AFTER={dim:120_000,off:600_000} as const;

const WAKE_EVENTS=['keydown','pointerdown','pointermove','wheel'] as const;
const JITTER_PX=8;
/** Another screen, player or open menu must not be obscured by home idle. */
const busy=()=>document.hidden||!!document.querySelector('dialog[open], .tv-keyboard, .tv-select, .tv-choice-overlay, .cinema-player');

export function useHomeIdle(enabled:boolean):{stage:HomeIdleStage;spot:[number,number]}{
  const [stage,setStage]=useState<HomeIdleStage>('none'),[step,setStep]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    const root=document.documentElement;
    let timer:ReturnType<typeof setTimeout>|undefined,current:HomeIdleStage='none';
    let focused:HTMLElement|undefined;
    const show=(next:HomeIdleStage)=>{
      if(current==='none'&&next!=='none'){const active=document.activeElement;focused=active instanceof HTMLElement&&active!==document.body?active:undefined;setStep(0);}
      current=next;setStage(next);
      root.classList.toggle('home-idle',next!=='none');root.classList.toggle('home-idle-off',next==='off');
      if(next==='none'&&focused){const target=focused.isConnected&&focused.getClientRects().length?focused:document.querySelector<HTMLElement>('.sidebar .nav-item.active, .hero button.primary');target?.focus({preventScroll:true});focused=undefined;}
    };
    const arm=(delay:number=HOME_IDLE_AFTER.dim)=>{
      clearTimeout(timer);
      timer=setTimeout(()=>{
        if(busy()){arm();return;}
        if(current==='none'){show('dim');arm(HOME_IDLE_AFTER.off-HOME_IDLE_AFTER.dim);}else show('off');
      },delay);
    };
    // Pointer jitter from a handheld Magic Remote is not meaningful activity.
    let anchor:[number,number]|undefined;
    let heldWakeKey:string|undefined,heldUntil=0,clickUntil=0;
    const consume=(e:Event)=>{e.preventDefault();e.stopImmediatePropagation();};
    const release=(e:KeyboardEvent)=>{if(isTizenStandalone&&heldWakeKey===(e.code||e.key)){heldWakeKey=undefined;consume(e);}};
    const click=(e:Event)=>{if(isTizenStandalone&&Date.now()<clickUntil){clickUntil=0;consume(e);}};
    // Window capture runs before the TV's normal D-pad handler. First wake
    // (including repeated sends from a held remote key) is not an app action.
    const wake=(event:Event)=>{
      if(isTizenStandalone&&event.type==='keydown'&&heldWakeKey){const key=event as KeyboardEvent;if((key.code||key.key)===heldWakeKey&&(key.repeat||Date.now()<heldUntil)){consume(event);arm();return;}heldWakeKey=undefined;}
      if(event.type==='pointermove'){
        const {clientX:x,clientY:y}=event as PointerEvent;
        if(anchor&&Math.abs(x-anchor[0])+Math.abs(y-anchor[1])<JITTER_PX)return;
        anchor=[x,y];
      }
      if(current!=='none'){
        if(isTizenStandalone&&event.type==='keydown'){const key=event as KeyboardEvent;heldWakeKey=key.code||key.key;heldUntil=Date.now()+700;}
        if(isTizenStandalone&&event.type==='pointerdown')clickUntil=Date.now()+500;
        show('none');
        if(event.type==='keydown'||event.type==='pointerdown')consume(event);
      }
      arm();
    };
    for(const name of WAKE_EVENTS)window.addEventListener(name,wake,true);
    if(isTizenStandalone){window.addEventListener('keyup',release,true);window.addEventListener('click',click,true);}
    arm();
    return()=>{clearTimeout(timer);for(const name of WAKE_EVENTS)window.removeEventListener(name,wake,true);if(isTizenStandalone){window.removeEventListener('keyup',release,true);window.removeEventListener('click',click,true);}root.classList.remove('home-idle','home-idle-off');};
  },[enabled]);
  useEffect(()=>{
    if(stage==='none')return;
    const timer=setInterval(()=>setStep(value=>value+1),stage==='dim'?DRIFT_EVERY.dim:DRIFT_EVERY.off);
    return()=>clearInterval(timer);
  },[stage]);
  return {stage:enabled?stage:'none',spot:driftSpot(step)};
}
