/** Samsung Discover artwork. Distant cards retain markup, not an image or a request.
 * Device-local, short-lived, never persistent. No catalog URLs are invented. */
const MAX_ACTIVE=12, MAX_WARM_ACTIVE=2, MAX_AHEAD=4, MAX_CACHED=36;
const MAX_BYTES=12*1024*1024, MAX_ITEM_BYTES=2*1024*1024, TTL=120000;
type Card={frame:HTMLSpanElement;slot:Element;row:Element;button:Element;raw:string[];key:string;
  width:number; visible:boolean; active?:HTMLImageElement;
  timer?:ReturnType<typeof setTimeout>;attempt:number;ordered:string[];winner?:string;
  wonAt:number;winnerSmall?:boolean;failedAt:number;miss?:string;missAt?:number;};
type Cached={img:HTMLImageElement;bytes:number;at:number};
const frames=new WeakMap<Element,Card>(), slots=new WeakMap<Element,Card>(),buttons=new WeakMap<Element,Card>();
const shown=new Set<Card>(), flight=new Set<Card>();
const cache=new Map<string,Cached>();let cacheBytes=0,ourCount=0,scheduled=0,priority:Card|undefined;
let direction:'left'|'right'|'up'|'down'='right',observer:IntersectionObserver|undefined;
let paused=false;
const cacheKey=(c:Card)=>c.key+'|'+(c.width<=185?'s':'m');
function removeCache(k:string){const hit=cache.get(k);if(hit){cache.delete(k);cacheBytes-=hit.bytes;}return hit;}
function take(c:Card){const hit=removeCache(cacheKey(c));return hit&&Date.now()-hit.at<TTL?hit.img:undefined;}
function cached(c:Card){const k=cacheKey(c),h=cache.get(k);if(!h)return false;if(Date.now()-h.at<TTL)return true;removeCache(k);return false;}
function put(c:Card,img:HTMLImageElement){
  const bytes=img.naturalWidth*img.naturalHeight*4;if(bytes<=0||bytes>MAX_ITEM_BYTES)return;
  const k=cacheKey(c);removeCache(k);cache.set(k,{img,bytes,at:Date.now()});cacheBytes+=bytes;
  while(cache.size>MAX_CACHED||cacheBytes>MAX_BYTES)removeCache(cache.keys().next().value!);
}
function options(c:Card){const s=c.raw[0],sm=s?.replace(/^(https:\/\/images\.metahub\.space\/poster\/)(?:medium|large)\//,'$1small/')
  .replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w500|w780)\//,'$1'+(c.width<=185?'w185':'w342')+'/');
  const list=Array.from(new Set([sm,...c.raw].filter(Boolean)));
  const ordered=c.winner&&Date.now()-c.wonAt<TTL?[c.winner,...list.filter(u=>u!==c.winner)]:list;
  return c.miss&&Date.now()-(c.missAt||0)<15000?ordered.filter(u=>u!==c.miss):ordered;
}
function stop(c:Card){const img=c.active;if(!img)return;clearTimeout(c.timer);c.timer=undefined;
  c.active=undefined;flight.delete(c);img.onload=null;img.onerror=null;
  if(!img.complete)img.removeAttribute('src');}
function display(c:Card,img:HTMLImageElement){if(img.parentNode!==c.frame){c.frame.textContent='';c.frame.appendChild(img);}c.frame.dataset.art='ready';}
function stash(c:Card){const img=c.frame.firstElementChild as HTMLImageElement|null;if(img){img.remove();put(c,img);}delete c.frame.dataset.art;}
function loadNext(c:Card){
  const url=c.ordered[c.attempt++];if(!url){c.failedAt=Date.now();schedule();return;}
  const img=new Image();img.alt='';img.decoding='async';c.active=img;flight.add(c);
  const fail=()=>{if(c.active!==img)return;stop(c);if(c.winner===url)c.winner=undefined;
    // Prefetch only the compact/preferred candidate, never download an original on speculation.
    if(c.visible&&!paused)loadNext(c);else{c.miss=url;c.missAt=Date.now();schedule();}};
  img.onload=()=>{if(c.active!==img)return;stop(c);c.winner=url;c.winnerSmall=img.naturalWidth*img.naturalHeight<=342*513;c.wonAt=Date.now();c.failedAt=0;img.className='loaded';
    if(c.visible&&!paused)display(c,img);else put(c,img);schedule();};
  img.onerror=fail;c.timer=setTimeout(fail,12000);img.src=url;
}
function start(c:Card){if(c.visible&&c.frame.firstElementChild)return;
  if(c.visible){const img=take(c);if(img){display(c,img);return;}}
  if(c.active||(!c.visible&&cached(c))||Date.now()-c.failedAt<(c.visible?1500:15000))return;
  c.ordered=options(c);c.attempt=0;loadNext(c);
}
function neighbor(c:Card,forward:boolean){let el=forward?c.slot.nextElementSibling:c.slot.previousElementSibling;
  while(el){const n=slots.get(el);if(n)return n;el=forward?el.nextElementSibling:el.previousElementSibling;}return undefined;}
function plan(c:Card|undefined){const result=new Set<Card>();
  const network=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
  if(!c||!c.visible||network?.saveData||/^(2g|slow-2g)$/.test(network?.effectiveType||''))return result;
  const add=(a:Card|undefined)=>{if(!a||a.visible||!a.raw.length)return;const s=options(a)[0];if(!s)return;
    // Warm known thumbnail endpoints only; an arbitrary full-size image may be very large.
    if((a.winner===s&&a.winnerSmall)||/^https:\/\/(?:image\.tmdb\.org\/t\/p\/w(?:185|342)\/|images\.metahub\.space\/poster\/small\/)/.test(s))result.add(a);};
  // After warming the horizontal edge, spend idle slots on the visible-width band in the
  // next unseen row. A partially visible row is already covered by shown.
  if(direction==='left'||direction==='right'){
    let f=direction==='right',edge=c,step:Card|undefined;
    while((step=neighbor(edge,f))&&step.visible)edge=step;
    if(!neighbor(edge,f)){f=!f;edge=c;while((step=neighbor(edge,f))&&step.visible)edge=step;}
    for(let i=0;i<MAX_AHEAD&&(step=neighbor(edge,f));i++){add(step);edge=step;}
  }
  const up=direction==='up',section=c.row.closest('.media-shelf');let el=up?section?.previousElementSibling:section?.nextElementSibling;
  let col=0,previous=neighbor(c,false);while(previous?.visible&&col<7){col++;previous=neighbor(previous,false);}
  for(let i=0;i<6&&el;i++,el=up?el.previousElementSibling:el.nextElementSibling){
    const row=el.querySelector('.poster-row:not(.wrap):not(.wide-row)');if(!row)continue;
    const center=Math.min(Math.max(0,col),row.children.length-1),before=result.size;
    for(const d of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6]){const e=row.children[center+d];if(e)add(slots.get(e));if(result.size>=before+7||result.size>=11)break;}
    if(result.size>before)break;
  }return result;
}
function run(){scheduled=0;if(!ourCount||paused)return;
  const lead=priority&&shown.has(priority)?priority:undefined;
  const prospective=plan(lead);
  

  // Cached visible artwork has no network cost. Compute real uncached
  // demand before deciding whether any old offscreen requests must retire.
  const visibleOrder=lead?[lead,...Array.from(shown).filter(c=>c!==lead)]:Array.from(shown);
  const waiting:Card[]=[];
  const now=Date.now();
  for(const c of visibleOrder){
    if(c.active||c.frame.firstElementChild)continue;
    const img=take(c);if(img){display(c,img);continue;}
    if(now-c.failedAt<1500)continue;
    const ordered=options(c);
    if(!ordered.length){c.failedAt=now;continue;}
    c.ordered=ordered;c.attempt=0;waiting.push(c);
  }

  // Intersection events can make every previous visible flight obsolete
  // before its slow server responds. Reclaim those slots ahead of current
  // work, not after the 12s timeout. Retain up to two useful/recent flights
  // when there is spare capacity to reduce reverse-scroll request churn.
  const offscreen=Array.from(flight).filter(c=>!c.visible);
  const victims=[...offscreen.filter(c=>!prospective.has(c)),...offscreen.filter(c=>prospective.has(c))];
  const retire=Math.min(victims.length,Math.max(0,
    victims.length-MAX_WARM_ACTIVE,flight.size+waiting.length-MAX_ACTIVE));
  for(let i=0;i<retire;i++)stop(victims[i]);
  for(const c of waiting){if(flight.size>=MAX_ACTIVE)break;loadNext(c);}
  let warm=Array.from(flight).filter(x=>!x.visible).length;
  for(const c of prospective){if(warm>=MAX_WARM_ACTIVE||flight.size>=MAX_ACTIVE)break;if(c.visible||c.active||cached(c))continue;
    start(c);if(c.active)warm++;}
}
function schedule(){if(!scheduled)scheduled=requestAnimationFrame(run);}
function key(ev:KeyboardEvent){const name=ev.key||({37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'} as Record<number,string>)[ev.keyCode];const dir=({ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'} as const)[name as 'ArrowLeft'];if(dir)direction=dir;}
function focus(e:FocusEvent){const button=e.target as Element|null;priority=button?buttons.get(button):undefined;schedule();}
function visibility(){paused=document.visibilityState==='hidden';if(paused){for(const c of Array.from(flight))stop(c);}else schedule();}
function onVisible(c:Card,on:boolean,width:number){if(width>0)c.width=width;c.visible=on;
  if(on){shown.add(c);if(!c.active&&!c.frame.firstElementChild){const img=take(c);if(img)display(c,img);}}
  else{shown.delete(c);stash(c);}schedule();
}
export function attachSamsungPoster(frame:HTMLSpanElement,raw:string[]){
  const row=frame.closest('main[data-page="Discover"] .poster-row:not(.wrap):not(.wide-row)'),button=frame.closest('.poster-card');
  if(!row||!button||typeof IntersectionObserver==='undefined')return;
  let slot=button;while(slot.parentElement&&slot.parentElement!==row)slot=slot.parentElement;
  if(!slot.parentElement||slot.parentElement!==row)return;
  const c:Card={frame,slot,button,row,raw,key:raw.join('\n'),width:200,visible:false,attempt:0,ordered:[],wonAt:0,failedAt:0};
  if(!ourCount++){window.addEventListener('keydown',key,true);document.addEventListener('focusin',focus,true);document.addEventListener('visibilitychange',visibility);visibility();}
  frame.dataset.samsungArt='';frames.set(frame,c);slots.set(slot,c);buttons.set(button,c);
  if(!observer)observer=new IntersectionObserver(entries=>{for(const e of entries){const a=frames.get(e.target);if(a)onVisible(a,e.isIntersecting&&e.intersectionRatio>=.01,e.boundingClientRect.width);}},{rootMargin:'0px',threshold:[0,.01]});
  observer.observe(frame);
  return ()=>{observer?.unobserve(frame);frames.delete(frame);slots.delete(slot);buttons.delete(button);shown.delete(c);if(priority===c)priority=undefined;
    stop(c);stash(c);delete frame.dataset.samsungArt;if(!--ourCount){window.removeEventListener('keydown',key,true);document.removeEventListener('focusin',focus,true);document.removeEventListener('visibilitychange',visibility);
    observer?.disconnect();observer=undefined;cache.clear();cacheBytes=0;if(scheduled)cancelAnimationFrame(scheduled);scheduled=0;}else schedule();};
}