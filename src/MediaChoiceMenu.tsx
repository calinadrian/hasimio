import TvChoiceOverlay from './webos/TvChoiceOverlay';
import {isTizenStandalone} from './webos/platform';
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {Check,ChevronDown} from 'lucide-react';

type Option={value:string;label:string;detail?:string};
type Props={label:string;value:string;options:Option[];onChange:(value:string)=>void;className?:string};
function focusOption(panel:HTMLElement,items:HTMLButtonElement[],index:number){
  const next=items[(index+items.length)%items.length];if(!next)return;
  items.forEach(item=>{item.tabIndex=item===next?0:-1});
  next.focus({preventScroll:true});next.scrollIntoView({block:'nearest',inline:'nearest'});
}
/** Compact choice menu: deterministic rows, check-only selection, remote and keyboard navigation. */
export default function MediaChoiceMenu({label,value,options,onChange,className=''}:Props){
  const [open,setOpen]=useState(false),id=useId();
  const wrapper=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
  const close=(returnFocus=false)=>{setOpen(false);if(returnFocus)trigger.current?.focus({preventScroll:true});};
  useLayoutEffect(()=>{
    if(!open||!panel.current)return;
    const element=panel.current,inside=(node:Node|null)=>!!node&&(!!wrapper.current?.contains(node)||element.contains(node)),buttons=()=>Array.from(element.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    let items=buttons();focusOption(element,items,Math.max(0,items.findIndex(b=>b.getAttribute('aria-checked')==='true')));
    const keys=(event:KeyboardEvent)=>{
      if(!inside(document.activeElement))return;
      const key=event.key;
      if(key==='Escape'||key==='GoBack'||key==='BrowserBack'||event.keyCode===461||(isTizenStandalone&&event.keyCode===10009)||key==='ArrowLeft'||key==='ArrowRight'||(key==='Tab'&&event.shiftKey)){event.preventDefault();event.stopPropagation();close(true);return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return;
      items=buttons();if(!items.length)return;
      event.preventDefault();event.stopPropagation();
      const from=Math.max(0,items.indexOf(document.activeElement as HTMLButtonElement));
      focusOption(element,items,key==='Home'?0:key==='End'?items.length-1:from+(key==='ArrowDown'?1:-1));
    };
    const outside=(event:PointerEvent)=>{if(!inside(event.target as Node))close(isTizenStandalone);};
    const blur=(event:FocusEvent)=>{if(event.relatedTarget&&!inside(event.relatedTarget as Node))close();};
    window.addEventListener('keydown',keys,true);
    document.addEventListener('pointerdown',outside,true);
    element.addEventListener('focusout',blur);
    return()=>{window.removeEventListener('keydown',keys,true);document.removeEventListener('pointerdown',outside,true);element.removeEventListener('focusout',blur);};
  },[open]);
  useEffect(()=>{setOpen(false);},[value]);
  const selected=options.find(option=>option.value===value);
  return <div ref={wrapper} className={'media-choice '+className}>
    <button ref={trigger} type="button" className="media-choice-trigger" aria-label={`${label}: ${selected?.label??value}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(current=>!current)} onKeyDown={event=>{if(!open&&(event.key==='ArrowDown'||event.key==='ArrowUp')){event.preventDefault();event.stopPropagation();setOpen(true);}}}><span>{selected?.label??value}</span><ChevronDown size={16} aria-hidden="true"/></button>
    {open&&<TvChoiceOverlay trigger={trigger} title={label}><div ref={panel} className="media-choice-popup" id={id} role="menu" aria-label={label}>{options.map(option=><button type="button" key={option.value} data-media-choice={option.value} role="menuitemradio" aria-checked={option.value===value} tabIndex={-1} onClick={()=>{onChange(option.value);close(true);}}><span>{option.label}{option.detail&&<small>{option.detail}</small>}</span><span className="media-choice-check">{option.value===value&&<Check size={15} aria-hidden="true"/>}</span></button>)}</div></TvChoiceOverlay>}
  </div>;
}
