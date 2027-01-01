import {useEffect,useRef,useState,type ReactNode} from 'react';
import {isTelevision} from './webos/platform';
import {isAndroidTV} from './android/platform';

// Mount the next group just before it scrolls into view. A real button keeps
// the rest reachable with a keyboard and when observation is unavailable.
export default function ProgressiveList<T>({items,step,children,label,initial=0,onExpand}:{
  items:T[];step:number;children:(item:T,index:number,all:T[])=>ReactNode;
  label:string;initial?:number;onExpand?:(count:number)=>void;
}){
  const [limit,setLimit]=useState(()=>Math.max(step,initial));
  const edge=useRef<HTMLButtonElement>(null);
  const expanded=useRef(onExpand);expanded.current=onExpand;
  const more=limit<items.length;
  useEffect(()=>{
    expanded.current?.(limit);
    const button=edge.current;
    if(!more||!button||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){
        observer.disconnect();
        setLimit(count=>Math.max(count,limit+step));
      }
    },{rootMargin:'650px 0px'});
    observer.observe(button);
    return ()=>observer.disconnect();
  },[limit,more,step,items.length]);
  if(isTelevision||isAndroidTV)return <>{items.map(children)}</>;
  return <>{items.slice(0,limit).map((item,i)=>children(item,i,items))}
    {more&&<button type="button" className="progressive-more button secondary" ref={edge} onClick={()=>setLimit(limit+step)}>{label}</button>}
  </>;
}
