import {useEffect,useRef,useState} from 'react';
import {type Meta} from '../media';
import {backdropSources} from '../poster-artwork';

// Preview artwork is decorative. Only one DOM image exists for this title,
// and we prefer the container-sized variant over a full-size catalog original.
const MAX_REMEMBERED=48, MISS_MS=120_000;
const remembered=new Map<string,{winner:string|undefined;expires:number}>();
function remember(key:string,winner?:string){
  remembered.delete(key);
  if(remembered.size>=MAX_REMEMBERED)remembered.delete(remembered.keys().next().value!);
  remembered.set(key,{winner,expires:winner?Infinity:Date.now()+MISS_MS});
}
function previewImages(meta:Meta){
  const paths=backdropSources(meta,'small').map(src=>
    src.replace(/^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w\d+)(\/)/i,'$1w500$2'));
  // An IMDb-size variant is cheap. Keep the original as a fallback for
  // providers with no small variant, but do not probe it just to test it.
  const sorted=paths.slice().sort((a,b)=>Number(b.includes('images.metahub.space/background/small/'))-Number(a.includes('images.metahub.space/background/small/')));
  const urls=[...new Set(sorted)];
  const key=urls.join('\n'),cached=remembered.get(key);
  if(cached&&cached.expires>Date.now()){
    if(!cached.winner)return {key,urls:[]};
    return {key,urls:[cached.winner,...urls.filter(src=>src!==cached.winner)]};
  }
  return {key,urls};
}
export function SamsungPreviewBackdrop({meta}:{meta:Meta}){
  const [{key,urls}]=useState(()=>previewImages(meta));
  const [attempt,setAttempt]=useState(0);
  const image=useRef<HTMLImageElement>(null);
  const src=urls[attempt];
  const advance=()=>{
    if(attempt+1>=urls.length)remember(key);
    setAttempt(index=>index===attempt?index+1:index);
  };
  useEffect(()=>{
    // Remove an unresolved source when navigating away so it can't hold
    // resources for subsequent cards. The poster scheduler stays independent.
    const element=image.current;
    return()=>{if(element&&!element.classList.contains('loaded'))element.removeAttribute('src');};
  },[src]);
  if(!src)return null;
  return <img key={src} ref={image} className="hero-backdrop samsung-preview-backdrop"
    src={src} alt="" style={{visibility:'hidden'}}
    onLoad={event=>{const el=event.currentTarget;remember(key,src);el.classList.add('loaded');el.style.visibility='visible';}}
    onError={advance}/>;
}
