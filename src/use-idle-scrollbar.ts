import {useLayoutEffect,type RefObject} from 'react';
import './media-surfaces.css';

export const SCROLLBAR_IDLE_MS=850;
const EDGE=5,MIN_THUMB=28;
let sequence=0;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

/** Keep the real scroll container for wheel, touch, keyboard and focus scrolling.
 * This zero-footprint sticky rail paints a thumb over it and drives scrollTop;
 * the old, transparent-but-space-reserving native gutter is not used. */
export function attachIdleScrollbar(target:HTMLElement){
  const detailModal=target.classList.contains('detail-dialog');
  const root=target.ownerDocument.documentElement;
  const supportsOverlay=typeof CSS!=='undefined'&&CSS.supports('scrollbar-width','none')&&!root.classList.contains('hasimio-tv')&&!root.classList.contains('hasimio-android-tv');
  if(!supportsOverlay){
    // Legacy TV/browser fallback: genuine native scrolling, always visible.
    const sync=()=>{
      if(detailModal){
        const s=getComputedStyle(target),b=(parseFloat(s.borderLeftWidth)||0)+(parseFloat(s.borderRightWidth)||0);
        target.style.setProperty('--detail-scrollbar-gutter',Math.max(0,Math.round(target.offsetWidth-target.clientWidth-b))+'px');
      }
    };
    target.classList.add('hasimio-native-scrollbar');
    const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(sync);observer?.observe(target);
    window.addEventListener('resize',sync);sync();
    return()=>{observer?.disconnect();window.removeEventListener('resize',sync);target.classList.remove('hasimio-native-scrollbar');target.style.removeProperty('--detail-scrollbar-gutter');};
  }
  const doc=target.ownerDocument,anchor=doc.createElement('div'),rail=doc.createElement('div'),thumb=doc.createElement('div');
  anchor.className='hasimio-overlay-anchor';rail.className='hasimio-overlay-rail';thumb.className='hasimio-overlay-thumb';
  rail.setAttribute('role','scrollbar');rail.setAttribute('aria-orientation','vertical');rail.setAttribute('aria-valuemin','0');rail.setAttribute('aria-valuemax','100');
  const generatedId=!target.id?('hasimio-scroll-surface-'+(++sequence)):undefined;
  if(generatedId)target.id=generatedId;
  rail.setAttribute('aria-controls',target.id);
  rail.appendChild(thumb);anchor.appendChild(rail);target.prepend(anchor);
  target.classList.add('hasimio-overlay-scrollbar','hasimio-idle-scrollbar');
  let timer:number|undefined,frame=0,hover=false,activePointer:number|undefined,dragOffset=0,thumbHeight=0,travel=0,maxScroll=0;
  const visible=()=>hover||activePointer!==undefined||rail===doc.activeElement;
  const hide=()=>{timer=undefined;if(!visible())target.classList.remove('hasimio-scrollbar-reveal');};
  const reveal=()=>{
    if(rail.hidden)return;
    target.classList.add('hasimio-scrollbar-reveal');
    window.clearTimeout(timer);timer=window.setTimeout(hide,SCROLLBAR_IDLE_MS);
  };
  const measure=()=>{
    const now=rail===doc.activeElement;
    // Set geometry before reading extent. A zero-height sticky anchor never
    // expands the viewport or consumes layout space.
    const height=Math.max(0,target.clientHeight-2*EDGE);
    rail.style.height=height+'px';
    maxScroll=Math.max(0,target.scrollHeight-target.clientHeight);
    rail.hidden=!(height>0&&maxScroll>1);rail.tabIndex=rail.hidden?-1:0;
    rail.setAttribute('aria-label','Scroll '+(detailModal?(target.classList.contains('source-sheet-dialog')?'Sources':'title details'):(target.getAttribute('aria-label')||'player menu')));
    if(rail.hidden){if(now)target.focus({preventScroll:true});target.classList.remove('hasimio-scrollbar-reveal');return;}
    thumbHeight=Math.min(height,Math.max(MIN_THUMB,height*target.clientHeight/target.scrollHeight));
    travel=Math.max(0,height-thumbHeight);
    const fraction=clamp(target.scrollTop/maxScroll,0,1);
    thumb.style.height=thumbHeight+'px';thumb.style.transform='translateY('+fraction*travel+'px)';
    rail.setAttribute('aria-valuenow',String(Math.round(fraction*100)));
  };
  const queue=()=>{if(!frame)frame=window.requestAnimationFrame(()=>{frame=0;measure();});};
  const scroll=()=>{measure();reveal();};
  const writeScroll=(y:number)=>{target.scrollTop=clamp(y,0,maxScroll);measure();reveal();};
  const pointerEnter=()=>{hover=true;reveal();};
  const pointerLeave=()=>{hover=false;reveal();};
  const pointerDown=(event:PointerEvent)=>{
    if(event.button!==0||rail.hidden||!travel)return;
    event.preventDefault();event.stopPropagation();
    rail.focus({preventScroll:true});activePointer=event.pointerId;rail.setPointerCapture(event.pointerId);
    const r=rail.getBoundingClientRect(),t=thumb.getBoundingClientRect(),offset=event.clientY-t.top;
    dragOffset=offset>=0&&offset<=t.height?offset:thumbHeight/2;
    writeScroll((event.clientY-r.top-dragOffset)/travel*maxScroll);
  };
  const pointerMove=(event:PointerEvent)=>{if(activePointer!==event.pointerId||!travel)return;event.preventDefault();writeScroll((event.clientY-rail.getBoundingClientRect().top-dragOffset)/travel*maxScroll);};
  const pointerEnd=(event:PointerEvent)=>{if(activePointer!==event.pointerId)return;activePointer=undefined;if(rail.hasPointerCapture(event.pointerId))rail.releasePointerCapture(event.pointerId);reveal();};
  const key=(event:KeyboardEvent)=>{
    let next=target.scrollTop;
    switch(event.key){case 'ArrowUp':next-=40;break;case 'ArrowDown':next+=40;break;case 'PageUp':next-=target.clientHeight*.9;break;case 'PageDown':next+=target.clientHeight*.9;break;case 'Home':next=0;break;case 'End':next=maxScroll;break;case ' ':next+=(event.shiftKey?-1:1)*target.clientHeight*.9;break;default:return;}
    event.preventDefault();event.stopPropagation();writeScroll(next);
  };
  target.addEventListener('scroll',scroll,{passive:true});target.addEventListener('focusin',reveal);
  rail.addEventListener('pointerenter',pointerEnter);rail.addEventListener('pointerleave',pointerLeave);
  rail.addEventListener('pointerdown',pointerDown);rail.addEventListener('pointermove',pointerMove);rail.addEventListener('pointerup',pointerEnd);rail.addEventListener('pointercancel',pointerEnd);rail.addEventListener('lostpointercapture',pointerEnd);
  rail.addEventListener('focus',reveal);rail.addEventListener('blur',reveal);rail.addEventListener('keydown',key);
  window.addEventListener('resize',queue,{passive:true});
  // Track content changes from asynchronous artwork, filtering, expansion and
  // switching player panels without coupling to those components.
  const observed=new Set<Element>(),resize=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(queue);
  const observe=()=>{
    const children=new Set([target,...Array.from(target.children).filter(el=>el!==anchor)]);
    for(const element of observed)if(!children.has(element)){resize?.unobserve(element);observed.delete(element);}
    for(const element of children)if(!observed.has(element)){resize?.observe(element);observed.add(element);}
  };
  const mutation=new MutationObserver(records=>{if(records.some(r=>!anchor.contains(r.target))){observe();queue();}});
  mutation.observe(target,{childList:true,subtree:true,characterData:true});
  observe();measure();
  return()=>{
    window.clearTimeout(timer);window.cancelAnimationFrame(frame);mutation.disconnect();resize?.disconnect();
    target.removeEventListener('scroll',scroll);target.removeEventListener('focusin',reveal);window.removeEventListener('resize',queue);
    anchor.remove();target.classList.remove('hasimio-overlay-scrollbar','hasimio-idle-scrollbar','hasimio-scrollbar-reveal');
    if(generatedId&&target.id===generatedId)target.removeAttribute('id');
  };
}

export function useIdleScrollbar(ref:RefObject<HTMLElement|null>,enabled:boolean,ancestor?:string,modeKey?:boolean){
  useLayoutEffect(()=>{
    const node=ref.current,target=ancestor?node?.closest<HTMLElement>(ancestor):node;
    if(!enabled||!target)return;
    return attachIdleScrollbar(target);
  },[ref,enabled,ancestor,modeKey]);
}
