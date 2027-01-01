import {useEffect,useRef,useState} from 'react';
import {type Meta} from './media';
import {posterSources} from './poster-artwork';
import {isTelevision} from './webos/platform';

export default function PosterImage({meta,loading='lazy'}:{meta:Meta;loading?:'lazy'|'eager'}){
  return <ArtImage sources={posterSources(meta)} loading={loading}/>;
}

/** The first of these images that loads. On the TV, images load only once they come near the screen. */
export function ArtImage({sources,loading='lazy'}:{sources:string[];loading?:'lazy'|'eager'}){
  const frame=useRef<HTMLSpanElement>(null),[visible,setVisible]=useState(!isTelevision||loading==='eager');
  useEffect(()=>{if(!isTelevision||loading==='eager'||!frame.current)return;const observer=new IntersectionObserver(entries=>setVisible(entries.some(entry=>entry.isIntersecting)),{rootMargin:'200px'});observer.observe(frame.current);return()=>observer.disconnect();},[loading]);
  // Reset failures whenever the supplied artwork changes. A keyed child also
  // keeps late errors from a previous title out of the new image.
  const content=visible?<ImageSources key={sources.join('\n')} sources={sources} loading={loading}/>:null;
  return isTelevision?<span className="tv-poster-frame" ref={frame}>{content}</span>:content;
}
function ImageSources({sources,loading}:{sources:string[];loading:'lazy'|'eager'}){
  const [attempt,setAttempt]=useState(0);
  const src=sources[attempt];
  return src?<img key={src} ref={image=>{if(image?.complete&&image.naturalWidth>0)image.classList.add('loaded');}} src={src} alt="" loading={loading} decoding="async" onLoad={event=>event.currentTarget.classList.add('loaded')} onError={()=>setAttempt(attempt+1)}/>:null;
}
