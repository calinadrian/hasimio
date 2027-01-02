import {useEffect,useRef,useState} from 'react';
import {type Meta} from './media';
import {posterSources} from './poster-artwork';
import {attachSamsungPoster} from './webos/samsung-artwork';
import './webos/samsung-artwork.css';
import {isTizenStandalone,isWebOS} from './webos/platform';

export default function PosterImage({meta,loading='lazy'}:{meta:Meta;loading?:'lazy'|'eager'}){
  const sources=posterSources(meta);
  if(isTizenStandalone&&loading==='lazy')return <SamsungPoster key={sources.join('\n')} sources={sources}/>;
  return <ArtImage sources={sources} loading={loading}/>;
}
function SamsungPoster({sources}:{sources:string[]}){
  const frame=useRef<HTMLSpanElement>(null),[legacy,setLegacy]=useState(false);
  useEffect(()=>{const n=frame.current;if(!n)return;const release=attachSamsungPoster(n,sources);if(!release)setLegacy(true);return release;},[]);
  if(!legacy)return <span className="tv-poster-frame" ref={frame}/>;
  {
    const first=sources[0];
    const small=first?.replace(/^(https:\/\/images\.metahub\.space\/poster\/)(medium|large)\//,'$1small/')
      .replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)(original|w500|w780)\//,'$1w342/');
    if(small&&small!==first)return <ArtImage sources={[small,...sources]} loading="lazy"/>;
  }
  return <ArtImage sources={sources} loading="lazy"/>;
}

const watchers=new WeakMap<Element,(visible:boolean)=>void>();
let tvObserver:IntersectionObserver|undefined;
function observePoster(node:Element,update:(visible:boolean)=>void){
  if(typeof IntersectionObserver==='undefined'){update(true);return;}
  tvObserver??=new IntersectionObserver(entries=>{
    for(const entry of entries)watchers.get(entry.target)?.(entry.isIntersecting&&entry.intersectionRatio>=0.01);
  },{rootMargin:'0px',threshold:[0,0.01]});
  watchers.set(node,update);tvObserver.observe(node);
  return ()=>{watchers.delete(node);tvObserver?.unobserve(node);};
}

/** Keep the proven winner only for this mounted Samsung card. Hidden images
 * still unmount, but repeated remote scrolls shouldn't retry known bad art.
 * A short TTL gives recovered CDN artwork another chance without permanent
 * negative entries, and any newly failed winner is immediately forgotten. */
const WINNER_TTL_MS=120_000;
type ArtWinner={key:string;src:string;at:number};

/** The first of these images that loads. On the TV, images load only once they come near the screen. */
export function ArtImage({sources,loading='lazy'}:{sources:string[];loading?:'lazy'|'eager'}){
  const frame=useRef<HTMLSpanElement>(null),[visible,setVisible]=useState(!isWebOS||loading==='eager');
  const winner=useRef<ArtWinner|undefined>(undefined),key=sources.join('\n');
  useEffect(()=>{if(!isWebOS||loading==='eager'||!frame.current)return;if(isTizenStandalone)return observePoster(frame.current,setVisible);const observer=new IntersectionObserver(entries=>setVisible(entries.some(entry=>entry.isIntersecting)),{rootMargin:'200px'});observer.observe(frame.current);return()=>observer.disconnect();},[loading]);
  const preferred=isTizenStandalone&&winner.current?.key===key&&Date.now()-winner.current.at<WINNER_TTL_MS?winner.current.src:undefined;
  const remember=(src:string)=>{if(!isTizenStandalone)return;const now=Date.now(),old=winner.current;if(old?.key!==key||old.src!==src||now-old.at>=WINNER_TTL_MS)winner.current={key,src,at:now};};
  const forget=(src:string)=>{if(winner.current?.key===key&&winner.current.src===src)winner.current=undefined;};
  // Reset failures whenever the supplied artwork changes. A keyed child also
  // keeps late errors from a previous title out of the new image.
  const content=visible?<ImageSources key={key} sources={sources} preferred={preferred} onSuccess={remember} onFailure={forget} loading={loading}/>:null;
  return isWebOS?<span className="tv-poster-frame" ref={frame}>{content}</span>:content;
}
function ImageSources({sources,preferred,onSuccess,onFailure,loading}:{sources:string[];preferred?:string;onSuccess:(src:string)=>void;onFailure:(src:string)=>void;loading:'lazy'|'eager'}){
  const [ordered]=useState(()=>preferred?[preferred,...sources.filter(src=>src!==preferred)]:sources);
  const [attempt,setAttempt]=useState(0);
  const src=ordered[attempt];
  const loaded=(image:HTMLImageElement)=>{image.classList.add('loaded');onSuccess(src);};
  return src?<img key={src} ref={image=>{if(image?.complete&&image.naturalWidth>0)loaded(image);}} src={src} alt="" loading={loading} decoding="async" onLoad={event=>loaded(event.currentTarget)} onError={()=>{onFailure(src);setAttempt(attempt+1);}}/>:null;
}
