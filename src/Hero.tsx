import {useEffect,useRef,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Clapperboard,Info,Play,Plus,Sparkles,Star,Tv} from 'lucide-react';
import {type Meta,releaseLabel} from './media';
import {type CardProgress} from './playback-progress';
import {backdropSources,firstImage,logoBrightness,logoSource,posterSources,probeImage,useImage} from './poster-artwork';
import {posterTitles} from './poster-registry';
import {fallbackTint,FeatureHorizon,mediaKind,shortEpisode,timeLeft} from './Poster';
import {useHomeIdle} from './home-idle';
import {isWebOS,isTizenStandalone} from './webos/platform';
import {createPortal} from 'react-dom';
import {TvIdleClock} from './webos/TvIdleClock';
import {isAndroidTV} from './android/platform';
import {synopsis} from './synopsis';
import {ArtImage} from './PosterImage';
import {SamsungPreviewBackdrop} from './webos/SamsungPreviewBackdrop';

type Props={desktop?:boolean;slides:{index:number;count:number;move:(step:number)=>void;items:Meta[]};featured:Meta;progressOf:(meta:Meta)=>CardProgress|undefined;label:(meta:Meta)=>string;saved:(meta:Meta)=>boolean;onPlay:(meta:Meta)=>void;onInfo:(meta:Meta)=>void;onToggleSave:(meta:Meta)=>void};

function SpotlightList({slides,offline}:{slides:Props['slides'];offline:boolean}){
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const target=list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    if(!target||!list.current)return;
    const view=list.current;
    const offset=target.offsetTop-view.scrollTop;
    if(offset<0)view.scrollTop=target.offsetTop;
    else if(offset+target.offsetHeight>view.clientHeight)view.scrollTop=target.offsetTop+target.offsetHeight-view.clientHeight;
  },[slides.index,slides.count]);
  return <section className="spotlight-list" aria-label="Featured titles">
    <div className="spotlight-heading">
      <h2>{offline?'Starter picks':'Spotlight'}</h2>
      <span className="spotlight-count" aria-hidden="true">{String(slides.index+1).padStart(2,'0')} <span>/ {String(slides.count).padStart(2,'0')}</span></span>
      <button aria-label="Previous featured title" onClick={()=>slides.move(-1)}><ChevronLeft size={18}/></button>
      <button aria-label="Next featured title" onClick={()=>slides.move(1)}><ChevronRight size={18}/></button>
    </div>
    <div className="spotlight-choices" ref={list}>
      {slides.items.map((meta,index)=><button key={meta.type+':'+meta.id} aria-pressed={index===slides.index}
        aria-label={'Feature '+meta.name} onClick={()=>slides.move(index-slides.index)}>
        <span className="spotlight-thumb" aria-hidden="true" style={{'--tint':fallbackTint(meta)} as React.CSSProperties}>
          <ArtImage sources={[...backdropSources(meta,'small'),...posterSources(meta)]}/>
        </span>
        <span className="spotlight-byline"><strong title={meta.name}>{meta.name}</strong>
          <small>{[mediaKind(meta),meta.releaseInfo?.slice(0,4)].filter(Boolean).join(' · ')}</small>
        </span>
      </button>)}
    </div>
  </section>;
}

// How long focus must rest on a poster before the spotlight follows it, so
// moving quickly along a row does not decode an image for every poster.
const SETTLE_MS=280;
// Samsung shows the title quickly but does not compete with poster artwork
// for bandwidth when the remote is still moving across the row.
const SAMSUNG_TITLE_SETTLE_MS=145,SAMSUNG_ART_SETTLE_MS=480;
// Show the new title even if its artwork is slow, rather than stall.
const ARTWORK_WAIT_MS=1200;
// The title's name stays hidden this long while its logo loads, so the name
// does not flash before the logo replaces it.
const LOGO_WAIT_MS=250;
// Logos darker than this (average of the brightest channel, 0–1) are replaced by the title's name. A navy logo
// scores about 0.41 and a black one 0.01; ordinary white, gold or red logos score 0.6 or more.
const DARK_LOGO=0.45;

/**
 * Discover's billboard: one title's artwork across the top of the home, its
 * logo (or name), a short description, Play and More info.
 * On the TV it follows the focused poster, as on Netflix: the top of the
 * screen shows that title's artwork and details while the shelves scroll
 * beneath it. Its buttons act on the featured title and return when focus
 * moves back up to them.
 */
export default function Hero({desktop,slides,featured,progressOf,label,saved,onPlay,onInfo,onToggleSave}:Props){
  const section=useRef<HTMLElement>(null);
  const [preview,setPreview]=useState<Meta>();
  const [samsungArt,setSamsungArt]=useState<Meta>();
  const idle=useHomeIdle(isWebOS||isAndroidTV);
  useEffect(()=>{
    if(!isWebOS)return;
    const root=document.documentElement;root.classList.add('tv-spotlight');
    let timer:ReturnType<typeof setTimeout>|undefined,fallback:ReturnType<typeof setTimeout>|undefined,request=0;
    const follow=(event:FocusEvent)=>{
      const target=event.target instanceof Element?event.target:undefined;
      if(!target)return;
      // Back on the spotlight's own buttons or the search bar: show the featured title again.
      if(section.current?.contains(target)||target.closest('.topbar')){clearTimeout(timer);clearTimeout(fallback);request++;setPreview(undefined);if(isTizenStandalone)setSamsungArt(undefined);return;}
      const card=target.closest('.poster-card');
      const meta=card&&!card.closest('dialog')?posterTitles.get(card):undefined;
      if(!meta){if(isTizenStandalone){clearTimeout(timer);clearTimeout(fallback);request++;}return;}
      clearTimeout(timer);clearTimeout(fallback);const current=++request;
      if(isTizenStandalone){
        timer=setTimeout(()=>{if(current===request)setPreview(meta);},SAMSUNG_TITLE_SETTLE_MS);
        fallback=setTimeout(()=>{if(current===request)setSamsungArt(meta);},SAMSUNG_ART_SETTLE_MS);
        return;
      }
      timer=setTimeout(()=>{
        const show=()=>{if(current===request){clearTimeout(fallback);setPreview(meta);}};
        // Decode the artwork and logo first, so text and image change together.
        const logo=logoSource(meta);
        void Promise.all([firstImage(backdropSources(meta)),logo?probeImage(logo):undefined]).then(show);
        fallback=setTimeout(show,ARTWORK_WAIT_MS);
      },SETTLE_MS);
    };
    document.addEventListener('focusin',follow);
    return()=>{document.removeEventListener('focusin',follow);clearTimeout(timer);clearTimeout(fallback);request++;root.classList.remove('tv-spotlight');};
  },[]);
  const previewing=!!preview&&!(preview.id===featured.id&&preview.type===featured.type);
  const shown=previewing?preview!:featured;
  const progress=progressOf(shown);
  // Card progress exists only for titles that were started or finished.
  const watching=!!progress&&!progress.completed;
  const featuredProgress=progressOf(featured);
  const resume=!!featuredProgress&&!featuredProgress.completed;
  const samsungPreview=isTizenStandalone&&previewing;
  const backdrop=useImage(samsungPreview?[]:backdropSources(shown));
  // On the TV, titles without wide artwork show their poster as key art on the right.
  const keyArt=!samsungPreview&&(!isWebOS||previewing)&&backdrop.settled&&!backdrop.src?posterSources(shown)[0]:undefined;
  // Use immediately readable title text on the Samsung preview. Its regular
  // featured billboard still keeps its normal logo and backdrop treatment.
  const logoUrl=samsungPreview?undefined:logoSource(shown);
  const logo=useImage(logoUrl?[logoUrl]:[]);
  const [logoWaited,setLogoWaited]=useState(false);
  useEffect(()=>{if(isTizenStandalone&&!logoUrl)return;setLogoWaited(false);const timer=setTimeout(()=>setLogoWaited(true),LOGO_WAIT_MS);return()=>clearTimeout(timer);},[logoUrl]);
  // A dark logo (navy on black, say) is unreadable over the artwork, so the title's name stands in for it.
  const [logoLight,setLogoLight]=useState<Record<string,boolean>>({});
  useEffect(()=>{const src=logo.src;if(!src||src in logoLight)return;let live=true;void logoBrightness(src).then(value=>{if(live)setLogoLight(previous=>({...previous,[src]:value===undefined||value>=DARK_LOGO}));});return()=>{live=false;};},[logo.src,logoLight]);
  const logoReady=logo.src?logoLight[logo.src]:undefined;
  const showLogo=!!logo.src&&logoReady===true;
  const title=showLogo?' has-logo':(logo.src&&logoReady===undefined&&!logoWaited)||(!logo.src&&!logo.settled&&!logoWaited)?' title-pending':'';
  const episode=watching?shortEpisode(progress!.episode):undefined;
  const kind=label(shown);
  const KindIcon=watching?Play:kind==='Series'?Tv:kind==='Anime'?Sparkles:Clapperboard;
  const kicker=watching?`Continue watching${episode?` · ${episode}`:''}`:isWebOS||kind==='Starter pick'?kind:`Featured ${kind.toLowerCase()}`;
  const inLibrary=saved(featured);
  const lineup=desktop&&slides.count>1;
  const stage=<section ref={section} aria-label={shown.name} className={`hero${isWebOS?' tv-spotlight':' billboard'}${!desktop&&!isAndroidTV&&!isWebOS?' touch-spotlight':''}${previewing?' previewing':''}${backdrop.settled&&!backdrop.src?' no-backdrop':''}`}>
    {!backdrop.src&&<FeatureHorizon meta={shown}/>}
    {samsungPreview?(samsungArt===shown?<SamsungPreviewBackdrop key={shown.type+':'+shown.id} meta={shown}/>:null):backdrop.src?<img key={backdrop.src} className="hero-backdrop" src={backdrop.src} alt="" onLoad={event=>event.currentTarget.classList.add('loaded')}/>
      :keyArt&&<img key={keyArt} className="hero-keyart" src={keyArt} alt="" onError={event=>{event.currentTarget.style.visibility='hidden';}}/>}
    <div className="hero-shade"/>
    <div className="hero-content">
      <span className="hero-kicker">{!isWebOS&&!isAndroidTV&&<KindIcon size={15} aria-hidden="true"/>}{desktop&&!watching?kind:kicker}</span>
      <div className={'hero-title'+title}>{showLogo&&<img key={logo.src} className="hero-logo" src={logo.src} alt=""/>}<h1 className={shown.name.length>6?'long':''}>{shown.name}</h1></div>
      <div className="hero-meta">
        {Number(shown.imdbRating)>0&&<span className="rating" aria-label={'IMDb rating '+shown.imdbRating}><Star size={15} fill="currentColor" aria-hidden="true"/>{shown.imdbRating}</span>}
        {shown.releaseInfo&&<span>{releaseLabel(shown.releaseInfo)}</span>}
        {shown.runtime&&<span>{shown.runtime}</span>}
        {!!shown.genres?.length&&<span className="hero-genres">{shown.genres.slice(0,2).join(' · ')}</span>}
      </div>
      {shown.description&&<p>{synopsis(shown.description)}</p>}
      <div className="hero-actions">
        <button className="button primary" onClick={()=>onPlay(featured)}><Play size={19} fill="currentColor"/> {resume?'Resume':'Play'}</button>
        <button className="button secondary" onClick={()=>onInfo(featured)}><Info size={19}/> More info</button>
        <button className={`button secondary hero-save${inLibrary?' is-saved':''}`} aria-pressed={inLibrary} aria-label={inLibrary?`Remove ${featured.name} from Watch later`:`Add ${featured.name} to Watch later`} title={inLibrary?'Remove from Watch later':'Add to Watch later'} onClick={()=>onToggleSave(featured)}>
          {inLibrary?<Check size={19}/>:<Plus size={19}/>}
          {!isWebOS&&<span>{inLibrary?'Saved':'Watch later'}</span>}
        </button>
      </div>
      {/* Computer and phone: a short bar under the buttons. Along the hero's bottom edge it would cut through the rows below. */}
      {watching&&!isWebOS&&<div className="hero-resume"><span className="hero-resume-track" aria-hidden="true"><span style={{width:`${Math.max(3,progress!.percent)}%`}}/></span>{timeLeft(progress!.duration-progress!.position)}</div>}
    </div>
    {!desktop&&!isWebOS&&!isAndroidTV&&slides.count>1&&slides.index>=0&&<div className="hero-carousel" role="group" aria-label="Featured titles">
      <button aria-label="Previous featured title" onClick={()=>slides.move(-1)}><ChevronLeft size={20}/></button>
      <span className="hero-steps" aria-hidden="true">{Array.from({length:slides.count},(_,i)=><i key={i} className={i===slides.index?'current':''}/>)}</span>
      <span className="hero-announcement" aria-live="polite" aria-atomic="true">{featured.name}, {slides.index+1} of {slides.count}</span>
      <button aria-label="Next featured title" onClick={()=>slides.move(1)}><ChevronRight size={20}/></button>
    </div>}
    {watching&&isWebOS&&<div className="hero-progress" aria-hidden="true"><span style={{width:`${progress!.percent}%`}}/></div>}
    {idle.stage!=='none'&&(isTizenStandalone?createPortal(<div className="samsung-idle-screen" data-idle-stage={idle.stage} aria-hidden="true"><TvIdleClock stage={idle.stage} spot={idle.spot}/></div>,document.body):<div className="home-idle-layer" aria-hidden="true"><span className="home-idle-mark" style={{left:`${6+idle.spot[0]*64}%`,top:`${8+idle.spot[1]*78}%`}}><Play size={14} fill="currentColor"/>hasimio</span></div>)}
  </section>;
  return desktop?<div className={'desktop-spotlight'+(lineup?' with-lineup':'')}>
    {stage}
    {lineup&&<SpotlightList slides={slides} offline={kind==='Starter pick'}/>}
    <span className="hero-announcement" aria-live="polite" aria-atomic="true">{featured.name}, {slides.index+1} of {slides.count}</span>
  </div>:stage;
}
