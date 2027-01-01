import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,ChevronLeft,ChevronRight,LoaderCircle,UserRound} from 'lucide-react';
import {isTelevision} from './webos/platform';
import {engineUrl} from './engine';
import {type Meta,safeHttp} from './media';
import type {CardProgress} from './playback-progress';
import Poster from './Poster';
import {backdropSources} from './poster-artwork';
import {ArtImage} from './PosterImage';
import MediaShelf from './MediaShelf';
import {englishMeta} from './english-meta';
import './people.css';

export type Person={id:string;name:string;titles?:number;role?:string};
type ActorPhoto={image:string;source:string;credit:string;license:string;licenseUrl?:string};
function useActorPhotos(people:Person[]){
  const ids=people.map(p=>p.id).filter(id=>/^nm\d+$/.test(id)).sort().join(',');
  const [photos,setPhotos]=useState<Record<string,ActorPhoto>>({});
  useEffect(()=>{
    setPhotos({});if(!ids)return;
    const controller=new AbortController();
    void fetch(engineUrl('/api/people/photos?ids='+encodeURIComponent(ids)),{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(45000)])})
      .then(async response=>{if(response.ok){const data=await response.json();if(!controller.signal.aborted)setPhotos(data.photos??{});}}).catch(()=>{});
    return()=>controller.abort();
  },[ids]);
  return photos;
}
function Portrait({name,photo,large=false}:{name:string;photo?:ActorPhoto;large?:boolean}){
  const words=name.trim().split(/\s+/);
  const initials=[words[0],words.length>1?words[words.length-1]:''].map(word=>Array.from(word)[0]).join('').toUpperCase();
  const image=safeHttp(photo?.image);
  return <span className={'person-avatar'+(large?' person-avatar-large':'')}><span aria-hidden="true">{initials||<UserRound size={large?32:20}/>}</span>{image&&<img key={image} src={image} alt="" loading="lazy" decoding="async" title={[photo?.credit,photo?.license].filter(Boolean).join(' · ')} onError={event=>{event.currentTarget.style.display='none';}}/>}</span>;
}
type PeopleData={people?:Person[];cast?:Person[];person?:Person;metas?:Meta[];hasMore?:boolean};
async function request(path:string,signal?:AbortSignal):Promise<PeopleData>{
  let response:Response;
  try{response=await fetch(engineUrl('/api/people/'+path),{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});}
  catch{throw new Error('Actor information isn’t available right now.');}
  const isJson=response.headers.get('content-type')?.includes('application/json');
  const data=isJson?await response.json().catch(()=>undefined):undefined;
  if(!response.ok||!data)throw Object.assign(new Error(data?.error||'Actor information isn’t available right now.'),{building:data?.state==='building'});
  return data;
}
const castCache=new Map<string,PeopleData>();
function usePeople(path:string,delay=250,cache?:Map<string,PeopleData>){
  const cached=cache?.get(path);
  const [data,setData]=useState<PeopleData|undefined>(cached),[error,setError]=useState(''),[loading,setLoading]=useState(!cached),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const hit=retry===0?cache?.get(path):undefined;
    if(hit){setData(hit);setError('');setLoading(false);return;}
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;setData(undefined);setError('');setLoading(true);
    async function load(){try{const result=await request(path,controller.signal);if(controller.signal.aborted)return;if(cache){cache.delete(path);cache.set(path,result);if(cache.size>100)cache.delete(cache.keys().next().value!);}setData(result);setError('');}catch(e){if(controller.signal.aborted)return;setError(e instanceof Error?e.message:'Actor information is unavailable.');if((e as {building?:boolean}).building)timer=setTimeout(()=>void load(),5000);}finally{if(!controller.signal.aborted)setLoading(false);}}
    if(delay>0)timer=setTimeout(()=>void load(),delay);else void load();
    return()=>{controller.abort();clearTimeout(timer);};
  },[path,retry,delay,cache]);
  const refresh=async()=>{cache?.delete(path);await fetch(engineUrl('/api/people/retry'),{method:'POST'}).catch(()=>{});setRetry(n=>n+1);};
  return {data,error,loading,refresh};
}
function Status({loading,error,onRetry}:{loading:boolean;error:string;onRetry:()=>void}){
  return <>{loading&&<p className="people-status" role="status"><LoaderCircle size={16} className="spin"/>Loading actor information…</p>}{error&&<div className="people-status" role="alert"><p>{error}</p><button className="button secondary" onClick={onRetry}>Retry</button></div>}</>;
}
function PersonButton({person,onSelect,photo}:{person:Person;onSelect:(person:Person)=>void;photo?:ActorPhoto}){
  return <button type="button" className="person-button" onClick={()=>onSelect(person)}
    aria-label={`View credits for ${person.name}${person.role?', as '+person.role:''}`} title={person.role?person.name+' · '+person.role:person.name}>
    <Portrait name={person.name} photo={photo}/>
    <span className="person-credit"><strong>{person.name}</strong>
      {person.role?<small>{person.role}</small>:person.titles!==undefined?<small>{person.titles} indexed {person.titles===1?'title':'titles'}</small>:null}
    </span>
    <ArrowUpRight className="person-open" size={16} aria-hidden="true"/>
  </button>;
}
function PeopleList({people,onSelect,heading,skeleton=false}:{people:Person[];onSelect:(person:Person)=>void;heading?:string;skeleton?:boolean}){
  const photos=useActorPhotos(people),row=useRef<HTMLDivElement>(null),[edges,setEdges]=useState({left:false,right:false});
  useEffect(()=>{
    const element=row.current;if(!element||!heading)return;
    const update=()=>{
      const left=element.scrollLeft>4,right=element.scrollWidth-element.clientWidth-element.scrollLeft>4;
      setEdges(old=>old.left===left&&old.right===right?old:{left,right});
    };
    const resize=new ResizeObserver(update);resize.observe(element);element.addEventListener('scroll',update,{passive:true});update();
    return()=>{resize.disconnect();element.removeEventListener('scroll',update);};
  },[people,heading]);
  function scroll(direction:number){
    const element=row.current;
    if(!element)return;
    const stride=(element.children[1] as HTMLElement)?.offsetLeft-(element.children[0] as HTMLElement)?.offsetLeft;
    const step=stride>0?Math.max(1,Math.floor(element.clientWidth/stride))*stride:element.clientWidth;
    element.scrollBy({left:step*direction,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  // Like the poster rows: a hidden scrollbar and arrows beside the heading (the TV remote scrolls by focus instead).
  return <>{heading&&<div className="people-heading"><h3>{heading}{people.length>0&&<small>{people.length}</small>}</h3>{!isTelevision&&(edges.left||edges.right)&&<div className="people-arrows"><button type="button" className="shelf-arrow" aria-label={`Previous ${heading.toLowerCase()}`} disabled={!edges.left} onClick={()=>scroll(-1)}><ChevronLeft size={20}/></button><button type="button" className="shelf-arrow" aria-label={`More ${heading.toLowerCase()}`} disabled={!edges.right} onClick={()=>scroll(1)}><ChevronRight size={20}/></button></div>}</div>}
    <div className={heading?'people-list people-list-arrows':'people-list'} ref={row} onKeyDown={event=>{
      if(event.defaultPrevented||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const buttons=Array.from(event.currentTarget.querySelectorAll('button')),index=buttons.indexOf(document.activeElement as HTMLButtonElement);
      if(index<0)return;
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:index+(event.key==='ArrowRight'?1:-1);
      const target=buttons[next];
      if(!target)return;
      event.preventDefault();event.stopPropagation();
      target.focus({preventScroll:true});target.scrollIntoView({block:'nearest',inline:'nearest'});
    }}>{skeleton?[0,1,2,3,4,5,6,7].map(index=><span key={index} className="person-skeleton" aria-hidden="true"><span className="person-avatar"/><span><i/><i/></span></span>):people.map(person=><PersonButton key={person.id} person={person} onSelect={onSelect} photo={photos[person.id]}/>)}</div></>;
}
export function ActorSearch({query,onSelect}:{query:string;onSelect:(person:Person)=>void}){
  const {data,error,loading}=usePeople('search?q='+encodeURIComponent(query),250);
  if(!loading&&(error||!data?.people?.length))return null;
  return <section className="people-section" aria-label="Actor search"><h2>Actors</h2><Status loading={loading} error="" onRetry={()=>{}}/>{data?.people?.length?<PeopleList people={data.people} onSelect={onSelect}/>:null}</section>;
}
export function TitleCast({meta,onSelect}:{meta:Meta;onSelect:(person:Person)=>void}){
  return /^tt\d+$/.test(meta.id)?<Cast id={meta.id} onSelect={onSelect}/>:null;
}
function Cast({id,onSelect}:{id:string;onSelect:(person:Person)=>void}){
  const {data,error,loading,refresh}=usePeople('title/'+id+'/cast',0,castCache);
  const [slow,setSlow]=useState(false);
  useEffect(()=>{if(!loading){setSlow(false);return;}const timer=setTimeout(()=>setSlow(true),450);return()=>clearTimeout(timer);},[loading,id]);
  // A title without credits simply has no Cast section, rather than one that says so.
  if(data&&!data.cast?.length&&!error&&!loading)return null;
  return <section className="people-section" aria-label="Cast">
    <PeopleList heading="Cast" people={data?.cast??[]} onSelect={onSelect} skeleton={loading&&!data?.cast?.length&&!error}/>
    <Status loading={loading&&slow} error={error} onRetry={()=>void refresh()}/>
  </section>;
}
export function ActorTitles({person,onBack,onOpen,saved,progressOf,onToggleSave,onToggleWatched}:{person:Person;onBack:()=>void;onOpen:(meta:Meta)=>void;saved:(meta:Meta)=>boolean;progressOf:(meta:Meta)=>CardProgress|undefined;onToggleSave?:(meta:Meta)=>void;onToggleWatched?:(meta:Meta)=>void}){
  const [type,setType]=useState(''),[items,setItems]=useState<Meta[]>([]),[hasMore,setHasMore]=useState(false);
  const photo=useActorPhotos([person])[person.id];
  const path=person.id+'/credits?type='+encodeURIComponent(type);
  const {data,error,loading,refresh}=usePeople(path,0);
  useEffect(()=>{setItems((data?.metas??[]).map(englishMeta));setHasMore(!!data?.hasMore);},[data]);
  return <section className="actor-page"><button className="shelf-back" onClick={onBack}><ChevronLeft size={17}/>Back to Discover</button><div className="section-intro">
    {items.length>0&&<div className="credit-backdrop" aria-hidden="true"><ArtImage sources={backdropSources(items[0],'small')}/></div>}
    <div className="actor-heading"><Portrait name={person.name} photo={photo} large/><div><h1>{person.name}</h1>{photo&&safeHttp(photo.source)&&<a className="actor-photo-credit" href={safeHttp(photo.source)} target="_blank" rel="noreferrer">Photo: {photo.credit||'Wikimedia Commons'}{photo.license?' · '+photo.license:''}</a>}</div></div><label className="actor-filter"><span className="sr-only">Filter actor titles</span><select aria-label="Filter actor titles" value={type} onChange={e=>setType(e.target.value)}><option value="">All titles</option><option value="movie">Movies</option><option value="series">TV series</option></select></label></div><p className="people-status">Cast credits for titles available in Hasimio’s IMDb index.</p><Status loading={loading} error={error} onRetry={()=>void refresh()}/>{items.length>0&&<MediaShelf title={type==='movie'?'Movies':type==='series'?'TV series':'Movies and series'} wrap hasMore={hasMore} onMore={async()=>{try{const next=await request(path+'&skip='+items.length);setItems(previous=>[...previous,...(next.metas??[]).map(englishMeta).filter(m=>!previous.some(p=>p.id===m.id))]);setHasMore(!!next.hasMore);return true;}catch{return false;}}}>{items.map(meta=><Poster key={meta.id} meta={meta} saved={saved(meta)} progress={progressOf(meta)} onClick={()=>onOpen(meta)} onToggleSave={onToggleSave?()=>onToggleSave(meta):undefined} onToggleWatched={onToggleWatched?()=>onToggleWatched(meta):undefined}/>)}</MediaShelf>}{data&&!loading&&!error&&!items.length&&<p className="people-status">No credits in this category.</p>}</section>;
}
