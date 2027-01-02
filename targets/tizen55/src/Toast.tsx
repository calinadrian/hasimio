import {useEffect,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {AlertCircle,AlertTriangle,Check,Info} from 'lucide-react';
import type {StatusTone} from './custom-colors';

export type Notice={id:number;text:string;undo?:()=>void;tone?:StatusTone};

let nextId=0;
let currentNotice:Notice|undefined;
let toastContainer:HTMLDialogElement|null=null;
let version=0;
const listeners=new Set<()=>void>();
function emit(){version++;for(const listener of listeners)listener();}
function subscribe(listener:()=>void){listeners.add(listener);return()=>listeners.delete(listener);}
function snapshot(){return version;}

/** Show a status toast (with optional Undo) without re-rendering the whole app shell. */
export function notify(text:string,undo?:()=>void,tone?:StatusTone){
  currentNotice={id:++nextId,text,undo,tone};
  emit();
}
export function watchSaveError(){
  notify('Couldn’t save watch history. Check storage on this device and try again.',undefined,'warning');
}
export function clearNotice(){
  if(!currentNotice)return;
  currentNotice=undefined;
  emit();
}
/** A modal dialog sits in the browser top layer, so toasts render inside it while open. */
export function setToastContainer(dialog:HTMLDialogElement|null){
  if(toastContainer===dialog)return;
  toastContainer=dialog;
  emit();
}

export default function ToastHost(){
  useSyncExternalStore(subscribe,snapshot);
  const [held,setHeld]=useState(false);
  const notice=currentNotice;
  useEffect(()=>{
    if(!notice||held)return;
    const id=notice.id;
    const timer=setTimeout(()=>{if(currentNotice?.id===id)clearNotice();},4500);
    return()=>clearTimeout(timer);
  },[notice?.id,held]);
  if(!notice)return null;
  const element=<div className="toast" role="status" onMouseEnter={()=>setHeld(true)} onMouseLeave={()=>setHeld(false)} onFocus={()=>setHeld(true)} onBlur={()=>setHeld(false)}>
    {notice.tone==='error'?<AlertCircle size={17} data-status-tone="error"/>:notice.tone==='warning'?<AlertTriangle size={17} data-status-tone="warning"/>:notice.tone==='info'?<Info size={17} data-status-tone="info"/>:<Check size={17} data-status-tone={notice.tone}/>}
    <span data-status-tone={notice.tone}>{notice.text}</span>
    {notice.undo&&<button className="toast-action" onClick={()=>{clearNotice();setHeld(false);notice.undo?.();}}>Undo</button>}
  </div>;
  return toastContainer&&toastContainer.open?createPortal(element,toastContainer):element;
}
