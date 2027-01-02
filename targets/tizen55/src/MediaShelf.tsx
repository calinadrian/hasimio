import {Children,useEffect,useRef,useState,type ReactNode} from 'react';
import {ChevronLeft,ChevronRight,LoaderCircle,RefreshCw} from 'lucide-react';
import './media-shelf.css';
import ProgressiveList from './ProgressiveList';
import {isTizenStandalone,isWebOS} from './webos/platform';
import {isSamsungRemoteFocus} from './webos/remote-focus';
import {isAndroidArm32,isAndroidTV} from './android/platform';

const pagedCatalog=isWebOS||isAndroidArm32;
const detailOpen=()=>document.documentElement.classList.contains('hasimio-detail-open')||!!document.querySelector('dialog.detail-dialog[open]');

export default function MediaShelf({initialCount,onExpand,title,shelfKey,source,children,wrap=false,hasMore=false,onMore,onBrowse,onBack,backLabel='Back to Discover',expanded=false,variant,availabilityMode=false,initialScan=false,emptyMessage}:{initialCount?:number;onExpand?:(count:number)=>void;title:string;shelfKey?:string;source?:string;children:ReactNode;wrap?:boolean;hasMore?:boolean;onMore?:(signal?:AbortSignal)=>Promise<boolean>;onBrowse?:()=>void;onBack?:()=>void;backLabel?:string;expanded?:boolean;variant?:'wide'|'ranked';availabilityMode?:boolean;initialScan?:boolean;emptyMessage?:string}){
  const section=useRef<HTMLElement>(null),row=useRef<HTMLDivElement>(null),busy=useRef(false),loader=useRef(onMore);
  const scrollTarget=useRef<{left:number;until:number}|null>(null);
  const scheduleMeasure=useRef<()=>void>(()=>{});
  loader.current=onMore;
  const childCount=Children.count(children);
  const [shownCount,setShownCount]=useState(40);
  const [mounted,setMounted]=useState(12);
  const limited=isTizenStandalone&&!wrap&&!expanded&&mounted<childCount;
  const nextIndex=useRef(0);
  const extend=()=>{if(limited)setMounted(n=>Math.min(childCount,n+12));};
  const [loading,setLoading]=useState(false),[failed,setFailed]=useState(false),[edges,setEdges]=useState({left:false,right:false});
  const visibleRef=useRef(false),activeCheck=useRef<AbortController|undefined>(undefined),autoRuns=useRef(0);
  const [visible,setVisible]=useState(false);
  const resumeCheck=useRef<'automatic'|'manual'|undefined>(undefined);
  const lastIntent=useRef({count:-1,at:0});
  // Source availability is more expensive than ordinary catalog paging.
  // Stop a background check when the shelf actually leaves the viewport,
  // the document becomes hidden, title details or playback owns the screen,
  // or this component unmounts.
  useEffect(()=>{
    if(!availabilityMode)return;
    const element=section.current;if(!element)return;
    const set=(intersecting:boolean)=>{
      const on=intersecting&&!detailOpen();
      visibleRef.current=on;setVisible(on);
      if(!on)activeCheck.current?.abort();
    };
    const measure=()=>{const rect=element.getBoundingClientRect();set(document.visibilityState!=='hidden'&&rect.bottom>0&&rect.top<innerHeight&&rect.right>0&&rect.left<innerWidth);};
    const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
      set(document.visibilityState!=='hidden'&&entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>0));
    }):undefined;
    observer?.observe(element);
    if(!observer){window.addEventListener('scroll',measure,{passive:true});window.addEventListener('resize',measure);}
    document.addEventListener('visibilitychange',measure);
    // Native dialogs do not change the background shelf’s intersection.
    // DetailDialog sets this root class during its layout effect.
    const modal=new MutationObserver(measure);
    modal.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    measure();
    return ()=>{modal.disconnect();observer?.disconnect();window.removeEventListener('scroll',measure);window.removeEventListener('resize',measure);document.removeEventListener('visibilitychange',measure);visibleRef.current=false;activeCheck.current?.abort();};
  },[availabilityMode]);
  async function load(automatic=false){
    if(busy.current||!loader.current||(availabilityMode&&(!visibleRef.current||detailOpen())))return;
    resumeCheck.current=undefined;
    const controller=availabilityMode?new AbortController():undefined;
    activeCheck.current=controller;
    busy.current=true;setLoading(true);setFailed(false);
    try{if(!await loader.current(controller?.signal)&&!controller?.signal.aborted)setFailed(true);}
    catch{if(!controller?.signal.aborted)setFailed(true);}
    finally{
      // Completed titles are retained in the scope cache. Only unfinished
      // checks resume, and an interrupted chunk does not use another slot.
      if(controller?.signal.aborted)resumeCheck.current=automatic?'automatic':'manual';
      else if(automatic)autoRuns.current++;
      activeCheck.current=undefined;busy.current=false;setLoading(false);
    }
  }
  useEffect(()=>{
    const element=row.current;if(!element||wrap){scheduleMeasure.current=()=>{};setEdges({left:false,right:false});return;}
    let frame=0;
    const measure=()=>{
      frame=0;
      const left=element.scrollLeft>4;
      const right=element.scrollWidth-element.clientWidth-element.scrollLeft>4;
      setEdges(previous=>previous.left===left&&previous.right===right?previous:{left,right});
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    scheduleMeasure.current=schedule;
    const clearTarget=()=>{scrollTarget.current=null;};
    const resize=new ResizeObserver(schedule);resize.observe(element);
    element.addEventListener('scroll',schedule,{passive:true});
    element.addEventListener('scrollend',clearTarget,{passive:true});
    element.addEventListener('wheel',clearTarget,{passive:true});
    element.addEventListener('touchstart',clearTarget,{passive:true});
    element.addEventListener('pointerdown',clearTarget,{passive:true});
    schedule();
    return()=>{
      scheduleMeasure.current=()=>{};
      if(frame)cancelAnimationFrame(frame);
      resize.disconnect();
      element.removeEventListener('scroll',schedule);
      element.removeEventListener('scrollend',clearTarget);
      element.removeEventListener('wheel',clearTarget);
      element.removeEventListener('touchstart',clearTarget);
      element.removeEventListener('pointerdown',clearTarget);
    };
  },[wrap]);
  useEffect(()=>{if(!wrap)scheduleMeasure.current();},[childCount,wrap,mounted]);
  useEffect(()=>{
    const element=row.current,last=element?.lastElementChild;
    if(availabilityMode||pagedCatalog||!element||!last||!hasMore||failed||loading||(wrap&&childCount>shownCount&&!isAndroidTV))return;
    // Observe the last actual card, so adding pages doesn't create empty tiles.
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))void load();},{root:wrap?null:element,rootMargin:wrap?'0px 0px 400px 0px':'0px 600px 0px 0px'});
    observer.observe(last);return()=>observer.disconnect();
  },[childCount,hasMore,failed,loading,wrap,shownCount,availabilityMode]);
  // Fill a small/empty visible shelf with at most three bounded chunks per
  // browse. Later batches follow ordinary carousel/collection navigation.
  useEffect(()=>{if(initialScan)autoRuns.current=0;},[initialScan]);
  useEffect(()=>{
    const resume=resumeCheck.current;
    if(!availabilityMode||!visible||!hasMore||loading||failed||(!resume&&(autoRuns.current>=3||(!initialScan&&childCount>=6))))return;
    const timer=setTimeout(()=>{
      if(!visibleRef.current||busy.current||detailOpen())return;
      void load(resume!=='manual');
    },autoRuns.current===0?0:1000);
    return ()=>clearTimeout(timer);
  },[availabilityMode,visible,hasMore,loading,failed,initialScan,childCount]);
  const nearEnd=()=>{
    if(!availabilityMode||!hasMore||failed||busy.current||!visibleRef.current)return;
    const last=lastIntent.current,now=Date.now();
    // An empty batch cannot create another near-end event by itself. A new
    // click on the ordinary next arrow is always allowed.
    if(last.count===childCount||now-last.at<1000)return;
    lastIntent.current={count:childCount,at:now};void load();
  };
  useEffect(()=>{
    if(!availabilityMode||!wrap||!visible||!hasMore||childCount>shownCount&&!pagedCatalog&&!isAndroidTV)return;
    let previous=window.scrollY;
    const scroll=()=>{
      const y=window.scrollY,down=y>previous;previous=y;
      const cards=row.current?.querySelectorAll<HTMLElement>('.poster-card');
      const last=cards?.[cards.length-1];
      if(down&&last&&last.getBoundingClientRect().bottom<=innerHeight+250)nearEnd();
    };
    window.addEventListener('scroll',scroll,{passive:true});
    return ()=>window.removeEventListener('scroll',scroll);
  },[availabilityMode,wrap,visible,hasMore,loading,failed,childCount,shownCount]);
  // TV: a page swaps in the next titles. Pressing Right on the last poster
  // (bootstrap.ts reports it as an edge) loads that page and focuses its first
  // poster, instead of an extra "Next page" stop below every shelf.
  const more=useRef({hasMore,loading});more.current={hasMore,loading};
  const focusFirst=useRef(false);
  useEffect(()=>{
    const element=row.current;if(!isWebOS||!element)return;
    const edge=(event:Event)=>{
      if((event as CustomEvent<string>).detail!=='ArrowRight'||more.current.loading)return;
      if(limited){nextIndex.current=mounted;focusFirst.current=true;extend();return;}
      if(!more.current.hasMore)return;
      nextIndex.current=isTizenStandalone?childCount:0;
      if(isTizenStandalone)setMounted(n=>Math.max(n,childCount+12));
      focusFirst.current=!availabilityMode;void load();
    };
    element.addEventListener('hasimio:edge',edge);return()=>element.removeEventListener('hasimio:edge',edge);
  },[availabilityMode,limited,mounted,childCount]);
  // The new page has rendered: continue from its first poster.
  useEffect(()=>{
    const element=row.current;if(!focusFirst.current||!element||loading)return;
    focusFirst.current=false;
    const cards=element.querySelectorAll<HTMLElement>('.poster-card');
    if(!nextIndex.current)element.scrollLeft=0;
    cards[Math.min(nextIndex.current,cards.length-1)]?.focus();
  },[childCount,loading,mounted]);
  const scroll=(direction:number)=>{
    const element=row.current;if(!element)return;
    const maxScroll=Math.max(0,element.scrollWidth-element.clientWidth);
    const active=scrollTarget.current&&Date.now()<scrollTarget.current.until?scrollTarget.current.left:element.scrollLeft;
    const step=Math.max(1,element.clientWidth*.9);
    if(availabilityMode&&direction>0&&hasMore&&(wrap||maxScroll-active<=step+4))void load();
    const items=Array.from(element.children) as HTMLElement[];
    const origin=items[0]?.offsetLeft??0;
    let next=active+direction*step;
    if(items.length){
      if(direction>0){
        const edge=active+element.clientWidth+4;
        const card=items.find(item=>item.offsetLeft-origin+item.offsetWidth>edge&&item.offsetLeft-origin>active+4);
        if(card)next=card.offsetLeft-origin;
      }else{
        const ideal=Math.max(0,active-step);
        if(ideal<=4){
          next=0;
        }else{
          let best:number|undefined,bestDistance=Infinity;
          for(const item of items){
            const left=item.offsetLeft-origin;
            if(left>=active-4)break;
            const distance=Math.abs(left-ideal);
            if(distance<bestDistance){bestDistance=distance;best=left;}
          }
          if(best!==undefined)next=best;
        }
      }
    }
    next=Math.max(0,Math.min(maxScroll,Math.round(next)));
    const instant=isAndroidTV||matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollTarget.current=instant?null:{left:next,until:Date.now()+900};
    element.scrollTo({left:next,behavior:instant?'instant':'smooth'});
  };
  return <section ref={section} className={'media-section media-shelf'+(wrap?' shelf-grid':'')+(availabilityMode?' availability-shelf':'')} aria-label={title} data-shelf-key={shelfKey}>
    {onBack&&<button className="shelf-back" onClick={onBack}><ChevronLeft size={17}/>{backLabel}</button>}
    <div className="row-heading"><>{expanded?<h1>{title}</h1>:<h3>{onBrowse?<button className="shelf-heading-button" onClick={onBrowse} aria-label={`Browse all ${title}`}>{title}<ChevronRight size={18}/></button>:title}</h3>}</>{source&&<span>{source}</span>}<span className="shelf-status" role="status">{loading&&<><LoaderCircle className="spin" size={15}/>{availabilityMode?'Checking sources.':'Loading titles.'}</>}</span>{failed&&<button className="shelf-retry" onClick={()=>void load()}><RefreshCw size={14}/>Retry loading titles</button>}{((!wrap&&(edges.left||edges.right))||(availabilityMode&&hasMore))&&<div className="shelf-controls"><button className="shelf-arrow" disabled={!edges.left} aria-label={`Scroll ${title} left`} onClick={()=>scroll(-1)}><ChevronLeft size={20}/></button><button className="shelf-arrow" disabled={!edges.right&&(!availabilityMode||!hasMore||loading)} aria-label={`Scroll ${title} right`} onClick={()=>scroll(1)}><ChevronRight size={20}/></button></div>}</div>
    <div className="shelf-stage" style={availabilityMode&&!childCount?{display:'none'}:undefined}>
      
      <div className={`poster-row${wrap?' wrap':''}${variant&&!wrap?' '+variant+'-row':''}`} ref={row} aria-label={`${title} titles`} onScroll={event=>{
        const element=event.currentTarget;
        if(limited&&element.scrollWidth-element.clientWidth-element.scrollLeft<600)extend();
        if(!wrap&&element.scrollLeft>0&&element.scrollWidth-element.clientWidth-element.scrollLeft<220)nearEnd();
      }} onKeyDown={event=>{
        if(wrap||!['ArrowLeft','ArrowRight'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey)return;
        const cards=Array.from(row.current?.querySelectorAll<HTMLButtonElement>('.poster-card')??[]);
        const index=cards.indexOf(event.target as HTMLButtonElement);if(index<0)return;
        event.preventDefault();const next=cards[index+(event.key==='ArrowRight'?1:-1)];
        if(next)next.focus({preventScroll:true});
        else if(event.key==='ArrowRight'&&availabilityMode&&hasMore)void load();
      }} onFocusCapture={event=>{
        if(limited){
          const cards=event.currentTarget.querySelectorAll('.poster-card');
          if(Array.from(cards).indexOf(event.target as Element)>=mounted-4)extend();
        }
        if(!wrap&&!(isTizenStandalone&&isSamsungRemoteFocus()))(event.target as HTMLElement).scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      }}>{wrap&&!pagedCatalog&&!isAndroidTV
        ?<ProgressiveList items={Children.toArray(children)} step={40} initial={initialCount} label="Show more titles" onExpand={count=>{setShownCount(count);onExpand?.(count)}}>{item=>item}</ProgressiveList>
        :isTizenStandalone&&!wrap&&!expanded?Children.toArray(children).slice(0,mounted):children}</div>

    </div>
    {availabilityMode&&!childCount&&emptyMessage&&<p className="romanian-availability-note" role="status">{loading?'Checking sources...':emptyMessage}</p>}
    {!availabilityMode&&pagedCatalog&&!isWebOS&&hasMore&&<button className="button secondary" disabled={loading} onClick={()=>void load()}>Next page</button>}
  </section>;
}


