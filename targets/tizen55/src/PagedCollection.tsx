import {useLayoutEffect,useRef,useState,type ReactNode,type CSSProperties} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import type {CardSize} from './card-size';
import './collection.css';

// Measure the space below the page controls. Preserve the current title across resizes.
export type PagePosition={key:string;offset:number};
type Props<T>={
  items:T[];label:string;viewKey:string;className:string;
  size?:CardSize;wide?:boolean;list?:boolean;captions?:boolean;position?:PagePosition;
  children:(item:T)=>ReactNode;
};
export function collectionLayout(width:number,height:number,size:CardSize,wide=false,captions=true){
  const gap=width<520?10:width<950?14:18;
  const target=width<520?(size==='small'?98:size==='large'?168:138):
    wide?315:size==='small'?136:size==='large'?224:159;
  const caption=wide||!captions?0:52;
  const ideal=wide?.55:1.48;
  let best={columns:1,rows:1,gap,artHeight:Math.max(96,height-caption)},cost=Infinity;
  // Favor the selected card size, then use an extra row when it avoids tall empty space.
  for(let rows=1;rows<=Math.max(1,Math.floor((height+gap)/(wide?128:165)));rows++){
    const available=(height+gap)/rows-gap-caption;
    for(let columns=1;columns<=Math.max(1,Math.floor((width+gap)/(wide?195:108)));columns++){
      const card=(width+gap)/columns-gap;
      const ratio=available/card;
      const mismatch=Math.abs(Math.log(card/target));
      const unused=Math.max(0,1-(card*(wide?.66:1.55))/available);
      const score=mismatch+unused*.68+Math.abs(Math.log(Math.max(.1,ratio)/ideal))*.83+
        Math.max(0,ideal*.85-ratio)*3;
      if(score>=cost)continue;
      cost=score;
      best={columns,rows,gap,artHeight:Math.max(1,Math.floor(Math.min(available,card*(wide?.66:1.55))))};
    }
  }
  return best;
}
export default function PagedCollection<T>({items,label,viewKey,className,size='medium',wide,list,captions=true,position,children}:Props<T>){
  const grid=useRef<HTMLDivElement>(null);
  const [dimensions,setDimensions]=useState({width:0,height:0});
  const [location,setLocation]=useState<PagePosition>(()=>position?{...position}:{key:viewKey,offset:0});
  const offset=location.key===viewKey?location.offset:0;
  useLayoutEffect(()=>{
    const el=grid.current;
    if(!el)return;
    const measure=()=>setDimensions(old=>old.width===el.clientWidth&&old.height===el.clientHeight?old:{width:el.clientWidth,height:el.clientHeight});
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  const {width,height}=dimensions;
  // Samsung scales the CSS caption area and grid spacing in rem, while
  // ResizeObserver measures physical pixels. Normalize only the TV Progress
  // grid to the design coordinate system and convert measured lengths back.
  const storedScale=typeof document!=='undefined'&&className.startsWith('progress-')?Number(document.documentElement.dataset.tizenUiSize)/100:1;
  const scale=storedScale>=1&&storedScale<=1.5?storedScale:1;
  const w=width/scale,h=height/scale;
  const logical=list?{columns:w>730?2:1,rows:Math.max(1,Math.floor(h/82)),gap:0,artHeight:82}:collectionLayout(w||750,h||400,size,wide,captions);
  const layout={...logical,gap:logical.gap*scale,artHeight:logical.artHeight*scale};
  const count=layout.columns*layout.rows;
  const pages=Math.ceil(items.length/count);
  const page=Math.max(0,Math.min(pages-1,Math.floor(offset/count)));
  const start=count*page;
  useLayoutEffect(()=>{
    if(!width||!height)return;
    if(position){position.key=viewKey;position.offset=start;}
    if(location.key!==viewKey||offset>=items.length&&offset>0)setLocation({key:viewKey,offset:start});
  },[width,height,position,start,offset,location.key,items.length,viewKey]);
  const go=(index:number)=>setLocation({key:viewKey,offset:Math.max(0,Math.min(pages-1,index))*count});
  const adjacent=width>=580?2:0;
  const display=Array.from(new Set([0,...Array.from({length:adjacent+1},(_,i)=>page+i-adjacent/2),pages-1]))
    .filter(n=>n>=0&&n<pages).sort((a,b)=>a-b);
  return <div className={'paged-collection'+(wide?' is-wide':list?' is-list':!captions?' no-captions':'')} onKeyDown={event=>{
    if(event.key!=='PageDown'&&event.key!=='PageUp')return;
    event.preventDefault();
    const withinGrid=grid.current?.contains(event.target as Node);
    go(page+(event.key==='PageDown'?1:-1));
    if(withinGrid)requestAnimationFrame(()=>grid.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true}));
  }}>
    <div ref={grid} className={'collection-grid '+className} style={{'--grid-columns':layout.columns,
      '--poster-height':layout.artHeight+'px','--grid-gap':layout.gap+'px'} as CSSProperties}>
      {!!width&&items.slice(start,start+count).map(children)}
    </div>
    <nav className="collection-pager" aria-label={label+' pages'}>
      <span role="status">{(start+1).toLocaleString()}–{Math.min(start+count,items.length).toLocaleString()} of {items.length.toLocaleString()} {label}</span>
      {pages>1&&<div>
        <button type="button" aria-label={'Previous '+label+' page'} disabled={!page} onClick={()=>go(page-1)}><ChevronLeft size={18}/></button>
        {width>=580?display.map((n,i)=><span key={n}>
          {n>display[i-1]+1&&<span aria-hidden="true">…</span>}
          <button type="button" aria-label={'Page '+(n+1)} aria-current={page===n?'page':undefined} onClick={()=>go(n)}>{n+1}</button>
        </span>):<span>{page+1} / {pages}</span>}
        <button type="button" aria-label={'Next '+label+' page'} disabled={page===pages-1} onClick={()=>go(page+1)}><ChevronRight size={18}/></button>
      </div>}
    </nav>
  </div>;
}
